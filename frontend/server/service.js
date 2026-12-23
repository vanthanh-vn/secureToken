import { createHmac, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { createTransfers } from "./transfers.js";
import { adminMethods, createAdminAudit } from "./admin-audit.js";
import { promisify } from "node:util";
import { ethers } from "ethers";

const derive = promisify(scrypt);
const secret = () => randomBytes(32).toString("hex");
const minute = 60_000;
const normalize = value => typeof value === "string" ? value.trim().toLowerCase() : "";
const gmail = value => /^[a-z0-9]+(?:\.[a-z0-9]+)*@gmail\.com$/.test(value) &&
  value.length <= 74 && value.split("@")[0].replaceAll(".", "").length >= 6;
const canonical = email => email.replace(/\.(?=[^@]*@)/g, "");

export class ApiError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function check(ok, message, status) {
  if (!ok) throw new ApiError(message, status);
}

export function createService({ db, chain, env, deliver, verifyGoogle, now = Date.now }) {
  const adminEmail = normalize(env.ADMIN_EMAIL);
  const transfers = createTransfers(db, chain, now);
  const audit = createAdminAudit(db, chain, now);
  db.exec("CREATE TABLE IF NOT EXISTS users (idx INTEGER PRIMARY KEY, username TEXT UNIQUE, displayName TEXT, email TEXT UNIQUE, salt TEXT, hash TEXT, address TEXT UNIQUE)");
  const users = () => db.prepare("SELECT * FROM users").all();
  if (!db.prepare("PRAGMA table_info(users)").all().some(column => column.name === "googleSub")) {
    db.exec("ALTER TABLE users ADD COLUMN googleSub TEXT");
  }
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users(googleSub)");
  db.exec("CREATE TABLE IF NOT EXISTS freeze_notes (txHash TEXT PRIMARY KEY, note TEXT NOT NULL)");
  const defaults = ["admin", "usera", "userb", "userc"].map((username, idx) => ({
    idx, username, displayName: idx ? "User " + "ABC"[idx - 1] : "Admin",
    email: idx ? normalize(env["USER_" + "ABC"[idx - 1] + "_EMAIL"]) : adminEmail,
    password: idx ? env["USER_" + "ABC"[idx - 1] + "_PASSWORD"] : env.ADMIN_PASSWORD,
  }));
  const directory = () => [...defaults, ...users()];
  const pending = new Map(), sessions = new Map(), limits = new Map();
  const otpKey = randomBytes(32);
  const mac = (id, code) => createHmac("sha256", otpKey).update(id + ":" + code).digest();
  function limit(key, max, duration) {
    let count = limits.get(key);
    if (!count || count.until <= now()) {
      count = { n: 0, until: now() + duration };
      limits.set(key, count);
    }
    check(++count.n <= max, "Quá nhiều yêu cầu. Thử lại sau " +
      Math.ceil((count.until - now()) / 1000) + " giây.", 429);
  }

  function checkIdentityAvailable(user) {
    const other = directory();
    check(!other.some(u => u.username === user.username || (u.email && canonical(u.email) === user.email)),
      "Tên đăng nhập hoặc Gmail đã được sử dụng.");
  }

  function walletSlots(addresses) {
    const registered = users();
    const indices = new Set(registered.map(u => u.idx));
    return addresses.map((address, idx) => {
      const record = idx < defaults.length ? defaults[idx] : registered.find(u => u.address?.toLowerCase() === address.toLowerCase());
      const state = idx < defaults.length ? "system" : record ? "assigned" : indices.has(idx) ? "reserved" : "available";
      return { idx, address, state, username: record?.username, displayName: record?.displayName };
    });
  }

  async function allocateWallet(user, addresses) {
    const insert = db.prepare(`INSERT INTO users (idx,username,displayName,email,salt,hash,address,googleSub)
      VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`);
    for (const { idx, address, state } of walletSlots(addresses)) {
      if (state !== "available" || await chain.reservedForRegistration(address)) continue;
      checkIdentityAvailable(user);
      const result = insert.run(idx, user.username, user.displayName, user.email,
        user.salt ?? null, user.hash ?? null, address, user.googleSub ?? null);
      if (result.changes) return { ...user, idx, address };
      checkIdentityAvailable(user);
    }
    throw new ApiError("Đã hết ví thử nghiệm khả dụng. Vui lòng liên hệ quản trị viên.");
  }

  async function beginRegistration(user) {
    checkIdentityAvailable(user);
    const addresses = await chain.accounts();
    for (const { address, state } of walletSlots(addresses)) {
      if (state === "available" && !await chain.reservedForRegistration(address)) return issue({ kind: "register", user });
    }
    throw new ApiError("Đã hết ví thử nghiệm khả dụng. Vui lòng liên hệ quản trị viên.");
  }

  async function issue(request, previousId) {
    const { kind, user, order } = request;
    if (order) session(request.token);
    checkPasswordVersion(user);
    const email = kind === "admin" ? adminEmail : user.email;
    if (kind === "admin") check(gmail(email), "Kiểm tra ADMIN_EMAIL trong .securetoken/config.env.", 503);
    const title = { register: "Xác nhận đăng ký", login: "Xác nhận đăng nhập", reset: "Đặt lại mật khẩu SecureToken",
      admin: "Xác minh 2 bước cho quyền Admin", transfer: "Xác nhận chuyển token" }[kind];
    const details = order
      ? ["Số lượng: " + order.amount + " SEC", "Từ: " + order.from, "Đến: " + order.to,
        "Ví thao tác: " + user.address, "Mã yêu cầu: " + request.requestId].join("\n")
      : "Tài khoản: @" + user.username + (kind === "register"
        ? "\nVí sẽ được cấp sau khi xác nhận mã." : "\nVí: " + user.address);
    const cooldown = "mail:" + kind + ":" + email;
    limit(cooldown, 1, minute);
    limit("hour:" + email, 12, 60 * minute);
    const id = secret();
    const code = String(randomInt(1_000_000)).padStart(6, "0");
    const expires = now() + 5 * minute;
    const slot = order ? "transfer:" + request.token : kind + ":" + user.email;
    const previous = pending.get(previousId);
    if (order && !previousId && !transfers.create(request.requestId, user.address, order, id, expires)) {
      return existingTransfer(user, order, request.requestId, request.token).then(result => {
        check(result, "Mã yêu cầu không khả dụng.", 409);
        return result;
      });
    }
    if (order && previousId) transfers.renew(request.requestId, id, expires);
    const displaced = [];
    for (const [key, item] of pending) if (item.slot === slot) {
      if (order && key !== previousId) {
        displaced.push(key);
        continue;
      }
      pending.delete(key);
    }
    const challenge = { id, kind, title, details, requestId: request.requestId, destination: email.slice(0, 2) + "***@gmail.com" };
    pending.set(id, { request, slot, digest: mac(id, code), expires, attempts: 5, challenge });
    try {
      await deliver(email, title, details, code);
    } catch (err) {
      if (order && !previousId) transfers.end(id, "failed");
      if (pending.delete(id)) {
        limits.delete(cooldown);
        if (previous && previous.expires > now()) {
          pending.set(previousId, previous);
          if (order) transfers.renew(request.requestId, previousId, previous.expires);
        }
      }
      if (err instanceof ApiError) throw err;
      throw new ApiError("Không gửi được OTP. Kiểm tra Gmail và mật khẩu ứng dụng trên máy chủ.", 503);
    }
    if (pending.has(id)) {
      for (const key of displaced) {
        if (pending.delete(key)) transfers.end(key, "cancelled");
      }
    }
    return { ...challenge,
      expiresIn: Math.ceil((expires - now()) / 1000), resendIn: 60 };
  }

  function session(token) {
    const entry = sessions.get(token);
    check(entry && entry.until > now(), "Phiên đã hết hạn. Vui lòng đăng nhập lại.", 401);
    return entry;
  }

  function resumeTransfer(requestId, token) {
    const item = [...pending.values()].find(p => p.request.kind === "transfer" && p.request.token === token &&
      p.request.requestId === requestId && p.expires > now());
    if (!item) return null;
    const expiresIn = Math.ceil((item.expires - now()) / 1000);
    return { ...item.challenge, expiresIn, resendIn: Math.max(0, expiresIn - 240) };
  }

  async function existingTransfer(user, order, requestId, token) {
    const [row] = await transfers.lookup(user.address, requestId);
    if (!row) return null;
    check(row.from === order.from && row.to === order.to && ethers.parseEther(row.amount) === ethers.parseEther(order.amount),
      "Mã yêu cầu này đã gắn với một lệnh chuyển khác.");
    return (row.status === "waiting" && resumeTransfer(requestId, token)) || row;
  }

  function checkPasswordVersion(user) {
    if (user.authSalt) check(db.prepare("SELECT salt FROM users WHERE idx=?").get(user.idx)?.salt === user.authSalt,
      "Mật khẩu đã đổi. Vui lòng bắt đầu lại.");
  }

  async function verify({ id, code }, token) {
    const item = pending.get(id);
    if (!item && token && typeof id === "string") {
      const existing = transfers.byChallenge(id, session(token).user.address);
      if (existing) return existing;
    }
    check(item && item.expires > now(), "Mã đã hết hạn hoặc không còn hiệu lực. Hãy gửi yêu cầu mới.");
    const { kind, order, token: bound } = item.request;
    let user = item.request.user;
    if (bound) {
      check(bound === token, "Mã không thuộc phiên này.");
      session(token);
    }
    if (typeof code !== "string" || !/^\d{6}$/.test(code) || !timingSafeEqual(item.digest, mac(id, code))) {
      if (--item.attempts === 0) {
        pending.delete(id);
        if (order) transfers.end(id, "cancelled");
      }
      throw new ApiError(item.attempts ? "Mã không đúng. Còn " + item.attempts + " lần thử." :
        "Đã hết lượt thử. Vui lòng yêu cầu mã mới.");
    }
    // Consume synchronously before any RPC, database or email work.
    pending.delete(id);
    checkPasswordVersion(user);
    if (kind === "reset") {
      db.prepare("UPDATE users SET salt=?, hash=? WHERE idx=?").run(item.request.salt, item.request.hash, user.idx);
      for (const [key, entry] of sessions) if (entry.user.idx === user.idx) sessions.delete(key);
      for (const [key, entry] of pending) if (entry.request.user.idx === user.idx) {
        pending.delete(key);
        if (entry.request.order) transfers.end(key, "cancelled");
      }
      return { passwordChanged: true };
    }
    if (kind === "transfer") return transfers.submit(item.request.requestId, user, order);

    const addresses = await chain.accounts();
    if (kind === "register") {
      user = await allocateWallet(user, addresses);
    }
    check(addresses[user.idx] === user.address, "Danh sách ví đã thay đổi. Vui lòng đăng nhập lại.");
    const privileged = kind !== "register" && await chain.privileged(user.address);
    if (privileged && kind !== "admin") return issue({ kind: "admin", user });
    const key = secret();
    const admin = kind === "admin" && privileged;
    checkPasswordVersion(user);
    const accounts = directory().filter(u => addresses[u.idx]).map(u => ({
      index: u.idx, address: addresses[u.idx], label: u.displayName + " (#" + u.idx + ")", username: u.username,
    }));
    const profile = { admin, accounts, address: user.address, username: user.username, displayName: user.displayName };
    sessions.set(key, { user, admin, profile, until: now() + 30 * minute });
    return { ...profile, token: key, expiresIn: 1800 };
  }

  return async function handle(action, body, token, ip) {
    for (const [id, item] of pending) {
      if (item.expires <= now()) pending.delete(id);
      else if (item.request.token && !(sessions.get(item.request.token)?.until > now())) {
        pending.delete(id);
        transfers.end(id, "cancelled");
      }
    }
    for (const map of [sessions, limits]) {
      for (const [id, item] of map) if (item.until <= now()) map.delete(id);
    }
    if (action === "logout") {
      sessions.delete(token);
      if (token) {
        for (const [id, item] of pending) if (item.request.token === token) {
          pending.delete(id);
          transfers.end(id, "cancelled");
        }
      }
      return {};
    }
    if (action === "cancel" || action === "resend") {
      const item = pending.get(body.id);
      check(item && (!item.request.token || item.request.token === token), "Yêu cầu không còn hiệu lực.");
      if (action === "cancel") {
        pending.delete(body.id);
        if (item.request.order) {
          transfers.end(body.id, "cancelled");
          const [row] = await transfers.lookup(item.request.user.address, item.request.requestId);
          return row;
        }
        return {};
      }
      if (item.request.token) session(token);
      return issue(item.request, body.id);
    }
    if (action === "verify") return verify(body, token);
    if (action === "google-config") return { clientId: env.GOOGLE_CLIENT_ID || "" };
    if (action === "reset") {
      limit("auth:" + ip, 20, 5 * minute);
      const email = normalize(body.email);
      check(gmail(email), "Vui lòng nhập Gmail đã đăng ký.");
      check(typeof body.password === "string" && body.password.length >= 8 && body.password.length <= 128,
        "Mật khẩu mới cần 8–128 ký tự.");
      const user = db.prepare("SELECT idx,email,address,username,salt AS authSalt FROM users WHERE email=? AND hash IS NOT NULL AND googleSub IS NULL").get(canonical(email));
      check(user, "Chức năng này dành cho Gmail đã tự đăng ký bằng mật khẩu SecureToken.");
      const salt = secret();
      const hash = (await derive(body.password, salt, 64)).toString("hex");
      return issue({ kind: "reset", user, salt, hash });
    }
    if (action === "google") {
      limit("auth:" + ip, 20, 5 * minute);
      check(env.GOOGLE_CLIENT_ID && verifyGoogle, "Chưa cấu hình GOOGLE_CLIENT_ID.", 503);
      check(typeof body.credential === "string" && body.credential.length > 0 &&
        body.credential.length <= 16384, "Thiếu thông tin xác nhận từ Google.");
      const profile = await verifyGoogle(body.credential);
      const email = canonical(normalize(profile?.email));
      check(typeof profile?.sub === "string" && profile.sub && profile.email_verified === true &&
        gmail(normalize(profile.email)), "Vui lòng chọn tài khoản Gmail đã được Google xác minh.");
      const existing = users().find(user => user.googleSub === profile.sub);
      if (existing) {
        check(existing.email === email, "Gmail đã thay đổi. Vui lòng liên hệ quản trị viên.");
        return issue({ kind: "login", user: existing });
      }
      check(body.register === true, "Gmail này chưa liên kết với Google. Hãy chọn Tạo tài khoản mới hoặc đăng nhập bằng mật khẩu.");
      const records = directory();
      check(!records.some(user => user.email && canonical(user.email) === email),
        "Gmail này đã có tài khoản SecureToken. Hãy đăng nhập bằng mật khẩu hiện tại.");
      const base = email.split("@")[0].slice(0, 16);
      let username = base;
      for (let suffix = 1; records.some(user => user.username === username); suffix++) {
        username = base + suffix;
      }
      const displayName = String(profile.name || base).trim().slice(0, 32) || base;
      return beginRegistration({ username, displayName, email, googleSub: profile.sub });
    }
    if (action === "register" || action === "login") {
      limit("auth:" + ip, 20, 5 * minute);
      const username = normalize(body.username);
      const password = body.password;
      check(typeof password === "string" && password.length && password.length <= 128,
        "Vui lòng nhập mật khẩu (tối đa 128 ký tự).");
      if (action === "register") {
        const email = normalize(body.email);
        check(gmail(email), "Vui lòng nhập địa chỉ @gmail.com hợp lệ.");
        check(/^[a-z0-9_.-]{3,24}$/.test(username), "Tên đăng nhập cần 3–24 ký tự gồm chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.");
        check(typeof body.displayName === "string" && body.displayName.trim() && body.displayName.length <= 32,
          "Vui lòng nhập tên hiển thị (tối đa 32 ký tự).");
        check(password.length >= 8, "Mật khẩu cần ít nhất 8 ký tự.");
        const user = { displayName: body.displayName.trim(), username,
          email: canonical(email), salt: secret() };
        checkIdentityAvailable(user);
        user.hash = (await derive(password, user.salt, 64)).toString("hex");
        return beginRegistration(user);
      }
      const record = directory().find(u => u.username === username ||
        (gmail(username) && u.email && canonical(u.email) === canonical(username)));
      const invalid = "Sai tên đăng nhập, Gmail hoặc mật khẩu.";
      check(record, invalid);
      if (record.idx < 4) {
        const prefix = record.idx === 0 ? "ADMIN" : "USER_" + "ABC"[record.idx - 1];
        check(gmail(record.email), "Kiểm tra " + prefix + "_EMAIL trong .securetoken/config.env.");
        check(record.password?.length >= 8, "Điền " + prefix +
          "_PASSWORD (ít nhất 8 ký tự) vào .securetoken/config.env rồi khởi động lại frontend. config.env.example chỉ là tệp mẫu.");
        check(password === record.password, invalid);
      } else {
        check(record.hash && record.salt, "Tài khoản này sử dụng Google. Hãy chọn đăng nhập bằng Google.");
        const hash = await derive(password, record.salt, 64);
        check(timingSafeEqual(hash, Buffer.from(record.hash, "hex")), invalid);
      }
      const address = (await chain.accounts())[record.idx];
      check(address && (!record.address || record.address === address), "Ví không khớp với mạng hiện tại.");
      const { idx, displayName, email } = record;
      return issue({ kind: idx === 0 ? "admin" : "login",
        user: { idx, username: record.username, displayName, email, address, authSalt: record.salt } });
    }
    const { user, admin, profile, until } = session(token);
    if (["admin-wallets", "admin-wallet-detail", "admin-audit"].includes(action)) {
      check(admin && await chain.hasAdminRole(user.address), "Cần phiên quản trị và quyền đang có hiệu lực.", 403);
      if (action === "admin-audit") {
        const before = body.before ?? Number.MAX_SAFE_INTEGER;
        check(Number.isSafeInteger(before) && before > 0, "Vị trí trang nhật ký không hợp lệ.");
        check(body.wallet === undefined || ethers.isAddress(body.wallet), "Địa chỉ ví không hợp lệ.");
        return audit.list(before, body.wallet ? ethers.getAddress(body.wallet) : null);
      }
      if (action === "admin-wallets") {
        const slots = walletSlots(await chain.accounts());
        await Promise.all(slots.map(async slot => {
          if (slot.state === "available" && await chain.reservedForRegistration(slot.address)) slot.state = "reserved";
        }));
        return { slots };
      }
      check(ethers.isAddress(body.address) && body.address !== ethers.ZeroAddress, "Địa chỉ ví không hợp lệ.");
      const detail = await chain.walletDetail(ethers.getAddress(body.address));
      if (detail.freeze) detail.freeze.note = db.prepare("SELECT note FROM freeze_notes WHERE txHash=?").get(detail.freeze.hash)?.note || "";
      return detail;
    }
    if (action === "transfer-history") {
      const before = body.before ?? Number.MAX_SAFE_INTEGER;
      check(Number.isSafeInteger(before) && before > 0, "Vị trí trang lịch sử không hợp lệ.");
      return transfers.history(user.address, before);
    }
    if (action === "transfer-requests") {
      check(body.requestId === undefined || (typeof body.requestId === "string" && body.requestId.length === 36),
        "Mã yêu cầu không hợp lệ.");
      const requests = await transfers.lookup(user.address, body.requestId);
      const resumable = new Set([...pending.values()].filter(item => item.request.token === token).map(item => item.request.requestId));
      return { requests: requests.map(row => ({ ...row, canVerify: row.status === "waiting" && resumable.has(row.requestId) })) };
    }
    if (action === "transfer-resume") {
      const challenge = resumeTransfer(body.requestId, token);
      check(challenge, "Mã OTP không còn trong phiên này. Hãy tra lại kết quả yêu cầu.");
      return challenge;
    }
    if (action === "resume") return { ...profile, expiresIn: Math.ceil((until - now()) / 1000) };
    if (action === "freeze-notes") {
      if (!admin || !await chain.hasAdminRole(user.address)) return {};
      return Object.fromEntries(db.prepare("SELECT txHash,note FROM freeze_notes").all().map(row => [row.txHash, row.note]));
    }
    if (action === "transfer") {
      check(ethers.isAddress(body.to) && body.to !== ethers.ZeroAddress, "Địa chỉ người nhận không hợp lệ.");
      const from = body.from === undefined ? user.address : body.from;
      check(ethers.isAddress(from) && from !== ethers.ZeroAddress, "Địa chỉ nguồn không hợp lệ.");
      check(typeof body.amount === "string" && /^\d{1,8}(\.\d{1,18})?$/.test(body.amount) &&
        ethers.parseEther(body.amount) > 0n, "Số lượng phải lớn hơn 0 và có tối đa 18 chữ số thập phân.");
      const order = { from: ethers.getAddress(from), to: ethers.getAddress(body.to), amount: body.amount };
      const requestId = body.requestId ?? randomUUID();
      check(typeof requestId === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(requestId),
        "Mã yêu cầu chuyển SEC không hợp lệ.");
      const existing = await existingTransfer(user, order, requestId, token);
      if (existing) return existing;
      await chain.validate(user, order);
      if (resumeTransfer(requestId, token)) return existingTransfer(user, order, requestId, token);
      return issue({ kind: "transfer", user, order, token, requestId });
    }
    check(action === "write", "Yêu cầu không hợp lệ.");
    const { method, args } = body;
    const allowed = ["approve", "burn"];
    if (admin) allowed.push(...adminMethods);
    check(allowed.includes(method) && Array.isArray(args) && args.every(a => typeof a === "string"),
      "Cần xác thực phù hợp cho thao tác này.", 403);
    const note = method === "freezeAccount" ? body.note : undefined;
    check(note === undefined || (typeof note === "string" && note.length <= 2000), "Ghi chú tối đa 2000 ký tự.");
    const transaction = adminMethods.includes(method) ? await audit.write(user, method, args) : await chain.write(user, method, args);
    if (note?.trim()) {
      try {
        db.prepare("INSERT INTO freeze_notes (txHash,note) VALUES (?,?)").run(transaction.hash, note.trim());
      } catch {
        return { ...transaction, warning: "Ví đã đóng băng nhưng chưa lưu được ghi chú vào cơ sở dữ liệu." };
      }
    }
    return transaction;
  };
}
