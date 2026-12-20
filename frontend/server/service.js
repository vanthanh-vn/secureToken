import { createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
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
  db.exec("CREATE TABLE IF NOT EXISTS users (idx INTEGER PRIMARY KEY, username TEXT UNIQUE, displayName TEXT, email TEXT UNIQUE, salt TEXT, hash TEXT, address TEXT UNIQUE)");
  const users = () => db.prepare("SELECT * FROM users").all();
  if (!db.prepare("PRAGMA table_info(users)").all().some(column => column.name === "googleSub")) {
    db.exec("ALTER TABLE users ADD COLUMN googleSub TEXT");
  }
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users(googleSub)");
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

  async function allocateWallet(user, addresses) {
    const insert = db.prepare(`INSERT INTO users (idx,username,displayName,email,salt,hash,address,googleSub)
      VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`);
    const used = new Set(users().map(record => record.idx));
    for (let idx = 4; idx < addresses.length; idx++) {
      const address = addresses[idx];
      if (used.has(idx) || await chain.privileged(address)) continue;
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
    const used = new Set(users().map(record => record.idx));
    check(addresses.some((_, idx) => idx >= 4 && !used.has(idx)), "Đã hết ví thử nghiệm.");
    return issue({ kind: "register", user });
  }

  async function issue(request, previousId) {
    const { kind, user, order } = request;
    const email = kind === "admin" ? adminEmail : user.email;
    if (kind === "admin") check(gmail(email), "Kiểm tra ADMIN_EMAIL trong .securetoken/config.env.", 503);
    const title = { register: "Xác nhận đăng ký", login: "Xác nhận đăng nhập",
      admin: "Xác minh 2 bước cho quyền Admin", transfer: "Xác nhận chuyển token" }[kind];
    const details = order
      ? ["Số lượng: " + order.amount + " SEC", "Từ: " + order.from, "Đến: " + order.to,
        "Ví thao tác: " + user.address].join("\n")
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
    for (const [key, item] of pending) if (item.slot === slot) pending.delete(key);
    pending.set(id, { request, slot, digest: mac(id, code), expires, attempts: 5 });
    try {
      await deliver(email, title, details, code);
    } catch (err) {
      if (pending.delete(id)) {
        limits.delete(cooldown);
        if (previous && previous.expires > now()) pending.set(previousId, previous);
      }
      if (err instanceof ApiError) throw err;
      throw new ApiError("Không gửi được OTP. Kiểm tra Gmail và mật khẩu ứng dụng trên máy chủ.", 503);
    }
    return { id, kind, title, details, destination: email.slice(0, 2) + "***@gmail.com",
      expiresIn: Math.ceil((expires - now()) / 1000), resendIn: 60 };
  }

  function session(token) {
    const entry = sessions.get(token);
    check(entry && entry.until > now(), "Phiên đã hết hạn. Vui lòng đăng nhập lại.", 401);
    return entry;
  }

  async function verify({ id, code }, token) {
    const item = pending.get(id);
    check(item && item.expires > now(), "Mã đã hết hạn hoặc không còn hiệu lực. Hãy gửi yêu cầu mới.");
    const { kind, order, token: bound } = item.request;
    let user = item.request.user;
    if (bound) {
      check(bound === token, "Mã không thuộc phiên này.");
      session(token);
    }
    if (typeof code !== "string" || !/^\d{6}$/.test(code) || !timingSafeEqual(item.digest, mac(id, code))) {
      if (--item.attempts === 0) pending.delete(id);
      throw new ApiError(item.attempts ? "Mã không đúng. Còn " + item.attempts + " lần thử." :
        "Đã hết lượt thử. Vui lòng yêu cầu mã mới.");
    }
    // Consume synchronously before any RPC, database or email work.
    pending.delete(id);
    if (kind === "transfer") return chain.transfer(user, order);

    const addresses = await chain.accounts();
    if (kind === "register") {
      user = await allocateWallet(user, addresses);
    }
    check(addresses[user.idx] === user.address, "Danh sách ví đã thay đổi. Vui lòng đăng nhập lại.");
    const privileged = kind !== "register" && await chain.privileged(user.address);
    if (privileged && kind !== "admin") return issue({ kind: "admin", user });
    const key = secret();
    const admin = kind === "admin" && privileged;
    sessions.set(key, { user, admin, until: now() + 30 * minute });
    const accounts = directory().filter(u => addresses[u.idx]).map(u => ({
      index: u.idx, address: addresses[u.idx], label: u.displayName + " (#" + u.idx + ")", username: u.username,
    }));
    return { token: key, admin, accounts, address: user.address, username: user.username,
      displayName: user.displayName, expiresIn: 1800 };
  }

  return async function handle(action, body, token, ip) {
    for (const [id, item] of pending) if (item.expires <= now()) pending.delete(id);
    for (const map of [sessions, limits]) {
      for (const [id, item] of map) if (item.until <= now()) map.delete(id);
    }
    if (action === "logout") {
      sessions.delete(token);
      if (token) {
        for (const [id, item] of pending) if (item.request.token === token) pending.delete(id);
      }
      return {};
    }
    if (action === "cancel" || action === "resend") {
      const item = pending.get(body.id);
      check(item && (!item.request.token || item.request.token === token), "Yêu cầu không còn hiệu lực.");
      if (action === "cancel") {
        pending.delete(body.id);
        return {};
      }
      if (item.request.token) session(token);
      return issue(item.request, body.id);
    }
    if (action === "verify") return verify(body, token);
    if (action === "google-config") return { clientId: env.GOOGLE_CLIENT_ID || "" };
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
        user: { idx, username: record.username, displayName, email, address } });
    }
    const { user, admin } = session(token);
    if (action === "transfer") {
      check(ethers.isAddress(body.to) && body.to !== ethers.ZeroAddress, "Địa chỉ người nhận không hợp lệ.");
      const from = body.from === undefined ? user.address : body.from;
      check(ethers.isAddress(from) && from !== ethers.ZeroAddress, "Địa chỉ nguồn không hợp lệ.");
      check(typeof body.amount === "string" && /^\d{1,8}(\.\d{1,18})?$/.test(body.amount) &&
        ethers.parseEther(body.amount) > 0n, "Số lượng phải lớn hơn 0 và có tối đa 18 chữ số thập phân.");
      const order = { from: ethers.getAddress(from), to: ethers.getAddress(body.to), amount: body.amount };
      await chain.validate(user, order);
      return issue({ kind: "transfer", user, order, token });
    }
    check(action === "write", "Yêu cầu không hợp lệ.");
    const { method, args } = body;
    const allowed = ["approve", "burn"];
    if (admin) allowed.push("mint", "pause", "unpause", "grantRole", "revokeRole",
      "freezeAccount", "unfreezeAccount", "transferOwnership", "acceptOwnership");
    check(allowed.includes(method) && Array.isArray(args) && args.every(a => typeof a === "string"),
      "Cần xác thực phù hợp cho thao tác này.", 403);
    return chain.write(user, method, args);
  };
}
