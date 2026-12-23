import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { ethers } from "ethers";
import { formatToken } from "../src/utils/format.js";
import { mergeHistory, matchesTransfer, inDateRange, indexTransferActors } from "../src/utils/history.js";
import { createTransfers } from "./transfers.js";
import { createAdminAudit } from "./admin-audit.js";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createService } from "./service.js";
import { createChain } from "./chain.js";
import { middleware, gmailDelivery, googleClientIdForServer } from "./api.js";

const require = createRequire(import.meta.url);
const ADMIN = "adminfixture@gmail.com";
process.env.HARDHAT_CONFIG = resolve("../blockchain/hardhat.config.js");
const hre = require("../../blockchain/node_modules/hardhat");

test("localhost can use its own Google client while public requests use the public audience", () => {
  const config = { GOOGLE_CLIENT_ID: "shared", GOOGLE_LOCAL_CLIENT_ID: " local " };
  assert.equal(googleClientIdForServer(config), "local");
  assert.equal(googleClientIdForServer(config, "https://demo.example"), "shared");
  assert.equal(googleClientIdForServer({ GOOGLE_CLIENT_ID: "shared" }), "shared");
  assert.equal(googleClientIdForServer({ GOOGLE_LOCAL_CLIENT_ID: "local" }, "https://demo.example"), "");
});

test("Gmail, admin 2FA and signed transfers on a temporary chain", async (t) => {
  const provider = new ethers.BrowserProvider(hre.network.provider, undefined, { cacheTimeout: -1 });
  const authority = ethers.Wallet.createRandom();
  const artifact = require("../../blockchain/artifacts/contracts/SecureToken.sol/SecureToken.json");
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, await provider.getSigner());
  const token = await factory.deploy(1000000, authority.address);
  await token.waitForDeployment();
  const chain = createChain(provider, { address: token.target, abi: artifact.abi, chainId: 31337 }, authority);
  const addresses = await chain.accounts();
  const gateway = createServer(middleware(() => ({}), provider));
  await new Promise(done => gateway.listen(0, "127.0.0.1", done));
  const rpc = new ethers.JsonRpcProvider("http://127.0.0.1:" + gateway.address().port + "/api/read");
  t.after(() => { rpc.destroy(); gateway.close(); });
  const readOnly = token.connect(rpc);
  assert.equal(await readOnly.owner(), addresses[0]);
  assert.equal((await readOnly.queryFilter(readOnly.filters.Transfer())).length, 1);
  const db = new DatabaseSync(":memory:");
  const mail = [];
  let time = Date.now();
  const advance = () => { time += 61000; };
  const env = { ADMIN_EMAIL: ADMIN, ADMIN_PASSWORD: "only-for-this-test" };
  let failMail = false;
  const handle = createService({ db, chain, env, now: () => time,
    deliver: (to, title, details, code) => {
      if (failMail) throw new Error("SMTP unavailable");
      mail.push({ to, title, details, code });
    } });
  const call = (action, data, key) => handle(action, data, key, "local");
  const verify = (challenge, key, code = mail.at(-1).code) => call("verify", { id: challenge.id, code }, key);
  t.after(() => { provider.destroy(); db.close(); });
  await assert.rejects(gmailDelivery({})(ADMIN, "test", "test", "000000"), /GMAIL_APP_PASSWORD/);

  const credentials = { username: "admin", password: env.ADMIN_PASSWORD, email: "other@gmail.com" };
  await assert.rejects(call("login", { ...credentials, password: "wrong" }), /Sai/);
  const challenge = await call("login", credentials);
  assert.equal(challenge.kind, "admin");
  assert.equal(mail.at(-1).to, ADMIN);
  assert.equal(challenge.token, undefined);
  assert.equal(challenge.code, undefined);
  await assert.rejects(call("write", { method: "pause", args: [] }), /Phiên/);
  const admin = await verify(challenge);
  assert.equal(admin.admin, true);
  await assert.rejects(verify(challenge), /hết hạn/);
  const form = { email: "new.user@gmail.com", displayName: "New User", username: "newuser", password: "mock-password" };
  await assert.rejects(call("register", { ...form, email: "test@example.com" }), /gmail.com/);
  await assert.rejects(call("register", { ...form, email: ADMIN }), /đã được sử dụng/);
  const signup = await call("register", form);
  assert.equal(mail.at(-1).to, "newuser@gmail.com");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users").get().n, 0);
  await assert.rejects(call("resend", { id: signup.id }), /Quá nhiều/);
  advance();
  const fresh = await call("resend", { id: signup.id });
  await assert.rejects(verify(signup), /hết hạn/);
  const user = await verify(fresh);
  const resumed = await call("resume", {}, user.token);
  assert.equal(resumed.address, user.address);
  assert.equal(resumed.admin, false);
  assert.equal(resumed.token, undefined);
  await assert.rejects(call("resume", {}), /Phiên/);
  const freeze = await call("write", { method: "freezeAccount", args: [addresses[3], "1"], note: "Kiểm tra báo cáo" }, admin.token);
  const inventory = await call("admin-wallets", {}, admin.token);
  assert.equal(inventory.slots.filter(s => s.state === "available").length, addresses.length - 5);
  assert.equal(inventory.slots[4].username, form.username);
  await assert.rejects(call("admin-wallets", {}, user.token), /quản trị/);
  const detail = await call("admin-wallet-detail", { address: addresses[3] }, admin.token);
  assert.equal(detail.frozen, true);
  assert.equal(detail.freeze.hash, freeze.hash);
  assert.equal(detail.freeze.note, "Kiểm tra báo cáo");
  assert.equal(detail.freeze.admin, admin.address);
  const logged = await call("admin-audit", { wallet: addresses[3] }, admin.token);
  assert.equal(logged.entries[0].hash, freeze.hash);
  assert.equal(logged.entries[0].actor, admin.address);
  assert.equal(logged.entries[0].status, "confirmed");
  assert.equal(logged.entries[0].method, "freezeAccount");
  await assert.rejects(call("write", { method: "freezeAccount", args: [addresses[3], "1"] }, admin.token));
  const rejected = (await call("admin-audit", {}, admin.token)).entries[0];
  assert.equal(rejected.status, "failed");
  assert.equal(rejected.hash, null);
  assert.equal((await call("admin-audit", { wallet: addresses[2] }, admin.token)).entries.length, 0);
  await assert.rejects(call("admin-audit", {}, user.token), /quản trị/);
  await assert.rejects(call("admin-wallet-detail", { address: addresses[3] }, user.token), /quản trị/);
  assert.equal((await call("freeze-notes", {}, admin.token))[freeze.hash], "Kiểm tra báo cáo");
  assert.deepEqual(await call("freeze-notes", {}, user.token), {});
  assert.equal(user.address, addresses[4]);
  assert.equal(user.admin, false);
  assert.ok(!JSON.stringify(user).includes(form.password));
  await assert.rejects(call("write", { method: "mint", args: [user.address, "1"] }, user.token), /xác thực/);
  await assert.rejects(call("write", { method: "transfer", args: [user.address, "1"] }, admin.token), /xác thực/);
  const order = { to: user.address, amount: "1.25", email: form.email };
  const intent = await call("transfer", order, admin.token);
  assert.equal(mail.at(-1).to, ADMIN);
  assert.ok(mail.at(-1).details.includes("1.25 SEC"));
  assert.equal(await token.balanceOf(user.address), 0n);
  await assert.rejects(verify(intent, user.token), /phiên/);
  const confirm = () => call("verify", { id: intent.id, code: mail.at(-1).code, to: addresses[1], amount: "9" }, admin.token);
  assert.equal((await call("transfer-resume", { requestId: intent.requestId }, admin.token)).id, intent.id);
  const attempts = await Promise.all([confirm(), confirm()]);
  assert.ok(attempts.every(a => a.requestId === intent.requestId));
  const again = await confirm();
  assert.equal(again.status, "confirmed");
  assert.equal(again.hash, attempts[0].hash);
  assert.equal((await call("transfer-requests", { requestId: intent.requestId }, user.token)).requests.length, 0);
  assert.equal((await call("transfer-history", { actor: admin.address }, user.token)).requests.length, 0);
  assert.equal((await call("transfer-history", {}, admin.token)).requests[0].requestId, intent.requestId);
  await assert.rejects(call("transfer-history", {}, undefined), /Phiên/);
  assert.equal(await token.balanceOf(user.address), ethers.parseEther("1.25"));

  await call("write", { method: "approve", args: [user.address, "100"] }, admin.token);
  const delegated = await call("transfer", { from: admin.address, to: addresses[2], amount: "0.0000000000000001" }, user.token);
  assert.equal(mail.at(-1).to, "newuser@gmail.com");
  const broadcast = chain.broadcastTransfer;
  const inspect = chain.inspectTransfer;
  let submittedHash, broadcasts = 0;
  chain.broadcastTransfer = async tx => {
    broadcasts++;
    submittedHash = await broadcast(tx);
    throw new Error("RPC disconnected after mining, before acknowledging the hash");
  };
  chain.inspectTransfer = async () => { throw new Error("RPC offline"); };
  const unknown = await verify(delegated, user.token);
  assert.equal(unknown.status, "submitted");
  assert.equal(unknown.hash, null);
  // A new API instance must reconcile from SQLite after login, even without the RPC acknowledgment.
  chain.inspectTransfer = inspect;
  const restarted = createService({ db, chain, env, now: () => time,
    deliver: (to, title, details, code) => mail.push({ code }) });
  const loginAgain = await restarted("login", { username: form.username, password: form.password }, null, "test");
  const newSession = await restarted("verify", { id: loginAgain.id, code: mail.at(-1).code }, null, "test");
  const lookup = await restarted("transfer-requests", { requestId: delegated.requestId }, newSession.token, "test");
  assert.equal(lookup.requests[0].status, "confirmed");
  assert.equal(lookup.requests[0].hash, submittedHash);
  const receipt = await rpc.getTransactionReceipt(submittedHash);
  const actors = new Map();
  indexTransferActors((await rpc.getBlock(receipt.blockNumber, true)).prefetchedTransactions, token.target, actors);
  const publicEvent = { from: admin.address, to: addresses[2], actor: actors.get(submittedHash), type: "Transfer" };
  assert.equal(publicEvent.actor, user.address);
  assert.ok(matchesTransfer(publicEvent, { type: "DELEGATED", search: "" }, addresses[2], () => ""));
  assert.equal((await verify(delegated, user.token)).hash, submittedHash);
  assert.equal(broadcasts, 1);
  chain.broadcastTransfer = broadcast;
  assert.equal(await token.balanceOf(addresses[2]), 100n);
  assert.equal(await token.allowance(admin.address, user.address), 0n);

  advance();
  const aborted = await call("transfer", order, admin.token);
  advance();
  failMail = true;
  await assert.rejects(call("transfer", { ...order, amount: "2" }, admin.token), /Không gửi được OTP/);
  failMail = false;
  assert.equal((await call("transfer-resume", { requestId: aborted.requestId }, admin.token)).id, aborted.id);
  await call("cancel", { id: aborted.id }, admin.token);
  assert.equal((await call("transfer-requests", { requestId: aborted.requestId }, admin.token)).requests[0].status, "cancelled");
  await assert.rejects(verify(aborted, admin.token), /hết hạn/);
  assert.equal(await token.balanceOf(user.address), ethers.parseEther("1.25"));
  const byGmail = await call("login", { ...credentials, username: ADMIN });
  assert.equal(byGmail.kind, "admin");
  assert.equal(mail.at(-1).to, ADMIN);
  const login = () => call("login", { username: form.email, password: form.password });
  const invalid = await login();
  const wrong = mail.at(-1).code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) await assert.rejects(verify(invalid, null, wrong), /không đúng|hết lượt/);
  await assert.rejects(verify(invalid), /hết hạn/);
  advance();
  const expired = await login();
  time += 300001;
  await assert.rejects(verify(expired), /hết hạn/);
  await call("write", { method: "grantRole", args: [await token.MINTER_ROLE(), user.address] }, admin.token);
  const mint = { method: "mint", args: [user.address, "100"] };
  await assert.rejects(call("write", mint, user.token), /xác thực/);
  const step = await verify(await login());
  assert.equal(step.kind, "admin");
  assert.equal(mail.at(-1).to, ADMIN);
  const elevated = await verify(step);
  await call("write", mint, elevated.token);
  assert.equal(await token.balanceOf(user.address), ethers.parseEther("1.25") + 100n);
  await call("logout", {}, elevated.token);
  await assert.rejects(call("write", mint, elevated.token), /Phiên/);
  advance();
  const oldLogin = await login();
  const beforeReset = await call("transfer", { to: admin.address, amount: "1" }, user.token);
  const reset = await call("reset", { email: form.email, password: "new-test-password" });
  assert.equal(mail.at(-1).to, "newuser@gmail.com");
  assert.deepEqual(await verify(reset), { passwordChanged: true });
  assert.equal(db.prepare("SELECT status FROM transfer_requests WHERE requestId=?").get(beforeReset.requestId).status, "cancelled");
  await assert.rejects(verify(oldLogin), /hết hạn/);
  await assert.rejects(call("resume", {}, user.token), /Phiên/);
  await assert.rejects(login(), /Sai/);
  advance();
  const updated = await call("login", { username: form.email, password: "new-test-password" });
  assert.equal(updated.kind, "login");
  assert.equal((await verify(updated)).kind, "admin");
  const nextSignup = await call("register", { ...form, email: "nextwallet@gmail.com", username: "nextwallet" });
  await call("write", { method: "freezeAccount", args: [addresses[5], "1"] }, admin.token);
  assert.equal((await call("admin-wallets", {}, admin.token)).slots[5].state, "reserved");
  assert.equal((await verify(nextSignup)).address, addresses[6]);
  await call("write", { method: "unfreezeAccount", args: [addresses[5]] }, admin.token);
  assert.equal((await call("admin-wallets", {}, admin.token)).slots[5].state, "available");
  time += 1800001;
  await assert.rejects(call("transfer", order, admin.token), /Phiên/);
});

test("token display preserves tiny and high-precision amounts", () => {
  assert.equal(formatToken(0n), "0");
  assert.equal(formatToken(1n), "< 0.0001");
  assert.equal(formatToken(1n, 18, 18), "0.000000000000000001");
  assert.equal(formatToken(ethers.parseEther("9999999.000000000000000001"), 18, 18), "9,999,999.000000000000000001");
});

test("admin audit recovers a submitted receipt after restart without repeating the command", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const actor = { username: "tester", address: ethers.getAddress(ethers.toBeHex(1, 20)) };
  const hash = ethers.toBeHex(9, 32);
  let writes = 0, receipt = null;
  const chain = {
    write: async (_user, _method, _args, submitted) => {
      writes++;
      submitted(hash);
      throw new Error("RPC offline");
    },
    adminReceipt: async () => receipt,
  };
  const audit = createAdminAudit(db, chain, Date.now);
  await assert.rejects(audit.write(actor, "pause", []), /offline/);
  assert.equal((await audit.list(999, null)).entries[0].status, "submitted");
  receipt = { status: 1 };
  const recovered = await createAdminAudit(db, chain, Date.now).list(999, null);
  assert.equal(recovered.entries[0].hash, hash);
  assert.equal(recovered.entries[0].status, "confirmed");
  assert.equal(writes, 1);
});

test("history joins one matching transfer log and combines local dates, type, status and search", () => {
  const from = "0xSource", to = "0xReceiver", actor = "0xOperator";
  const createdAt = new Date(2026, 5, 2, 23, 59, 59, 999).getTime();
  const request = { requestId: "request-one", from, to, actor, amount: "0.000000000000000001",
    createdAt, hash: "0xABC", status: "confirmed" };
  const event = { type: "Transfer", txHash: "0xabc", from, to, value: 1n, timestamp: (createdAt + 1) / 1000 };
  const rows = mergeHistory([{ ...event, id: "log-other", value: 2n }, { ...event, id: "log-one" }],
    [request, { ...request, requestId: "waiting", hash: null, status: "waiting" }]);
  assert.equal(rows.length, 3);
  const row = rows.find(t => t.requestId === request.requestId);
  assert.equal(row.id, "log-one");
  assert.equal(row.value, 1n);
  const filters = { type: "DELEGATED", start: "2026-06-02", end: "2026-06-02", status: "confirmed", search: "Request-One" };
  assert.equal(matchesTransfer(row, filters, actor, () => ""), true);
  assert.equal(matchesTransfer(row, { ...filters, status: "expired" }, actor, () => ""), false);
  assert.equal(matchesTransfer(row, { ...filters, type: "SENT" }, actor, () => ""), false);
  assert.equal(matchesTransfer(row, { ...filters, type: "RECEIVED" }, to, () => ""), true);
  assert.equal(inDateRange(createdAt + 1, filters.start, filters.end), false);
  assert.equal(inDateRange(0, filters.start, ""), false);
});

test("private history pages include older requests and reconcile expired OTPs", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const store = createTransfers(db, {}, () => 100);
  const order = { from: "wallet-A", to: "wallet-B", amount: "1" };
  for (let i = 1; i <= 56; i++) store.create(String(i), order.from, order, "otp-" + i, 90);
  store.create("private", order.to, order, "other-otp", 200);
  const first = await store.history(order.from, Number.MAX_SAFE_INTEGER);
  store.create("new", order.from, order, "new-otp", 200);
  const older = await store.history(order.from, first.next);
  assert.equal(first.requests.length, 50);
  assert.equal(older.next, null);
  assert.equal(older.requests.length, 6);
  const ids = [...first.requests, ...older.requests].map(row => row.requestId);
  assert.equal(new Set(ids).size, 56);
  assert.ok(!ids.includes("private"));
  assert.equal(older.requests.at(-1).status, "expired");
});

test("lost HTTP confirmation can be retried and looked up after reopening SQLite on the persistent demo chain", async t => {
  const { startLocalNode } = require("../../blockchain/scripts/local-node.js");
  const dir = mkdtempSync(resolve(tmpdir(), "sec-request-test-"));
  let db, server;
  const node = await startLocalNode(dir, 0, resolve(dir, "frontend.json"));
  t.after(async () => {
    if (server?.listening) await new Promise(done => server.close(done));
    db?.close();
    await node.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 4 });
  });
  const authority = new ethers.Wallet(readFileSync(resolve(dir, "authority.key"), "utf8"));
  const artifact = JSON.parse(readFileSync(resolve(dir, "frontend.json"), "utf8"));
  const chain = createChain(node.provider, artifact, authority);
  const file = resolve(dir, "accounts.sqlite");
  let code, handle, dropResponse = false, sentMail = 0;
  const env = { ADMIN_EMAIL: ADMIN, ADMIN_PASSWORD: "temporary-test-password" };
  function openApi() {
    db = new DatabaseSync(file);
    handle = createService({ db, chain, env, deliver: async (_to, _title, _details, otp) => { code = otp; sentMail++; } });
  }
  openApi();
  server = createServer((req, res) => {
    if (dropResponse && req.url === "/api/verify") {
      dropResponse = false;
      res.end = () => res.destroy();
    }
    return middleware(handle, node.provider)(req, res);
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const base = "http://127.0.0.1:" + server.address().port;
  let session;
  async function post(action, body) {
    const response = await fetch(base + "/api/" + action, { method: "POST", body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session } });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  }
  async function login() {
    const challenge = await post("login", { username: "admin", password: env.ADMIN_PASSWORD });
    session = (await post("verify", { id: challenge.id, code })).token;
  }
  await login();
  const receiver = (await chain.accounts())[4];
  const order = { requestId: randomUUID(), to: receiver, amount: "0.000000000000000001" };
  const challenge = await post("transfer", order);
  const confirmation = { id: challenge.id, code };
  assert.equal((await post("transfer", order)).id, challenge.id);
  assert.equal(sentMail, 2);
  await assert.rejects(post("transfer", { ...order, amount: "2" }), /lệnh chuyển khác/);
  dropResponse = true;
  await assert.rejects(post("verify", confirmation), /fetch failed/);
  const retry = await post("verify", confirmation);
  assert.equal(retry.status, "confirmed");
  assert.equal(retry.requestId, order.requestId);
  assert.equal((await post("transfer", order)).hash, retry.hash);
  db.close();
  openApi();
  await login();
  const { requests } = await post("transfer-requests", {});
  assert.equal(requests.length, 1);
  assert.equal(requests[0].hash, retry.hash);
  assert.equal(requests[0].status, "confirmed");
  assert.equal(await node.token.balanceOf(receiver), 1n);
  assert.equal((await node.token.queryFilter(node.token.filters.Transfer(null, receiver))).length, 1);
});

test("Google signup verifies Gmail by OTP and returns the same wallet on later login", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const profile = { sub: "google-account-id", email: "demo.user@gmail.com", name: "Minh An", email_verified: true };
  const addresses = Array.from({length: 6}, (_, index) => ethers.getAddress(ethers.toBeHex(index + 1, 20)));
  let code;
  const service = createService({ db, env: { GOOGLE_CLIENT_ID: "test-client", ADMIN_EMAIL: ADMIN },
    chain: { accounts: async () => addresses, privileged: async () => false, reservedForRegistration: async () => false },
    verifyGoogle: async credential => {
      assert.equal(credential, "test-credential");
      return profile;
    },
    deliver: (to, title, details, otp) => { assert.equal(to, "demouser@gmail.com"); code = otp; },
  });
  const google = register => service("google", { credential: "test-credential", register, email: ADMIN }, null, "test");
  const verify = challenge => service("verify", { id: challenge.id, code }, null, "test");
  await assert.rejects(google(false), /chưa liên kết/);
  profile.email_verified = false;
  await assert.rejects(google(true), /xác minh/);
  profile.email_verified = true;
  const signup = await google(true);
  assert.equal(signup.token, undefined);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users").get().n, 0);
  const user = await verify(signup);
  assert.equal(user.displayName, "Minh An");
  assert.equal(user.address, addresses[4]);
  assert.equal(user.admin, false);
  assert.equal((await verify(await google(false))).address, user.address);
  profile.sub = "other-id";
  await assert.rejects(google(true), /đã có tài khoản/);
  profile.email = ADMIN;
  await assert.rejects(google(true), /đã có tài khoản/);
});

test("simultaneous registrations receive distinct wallets and keep the original OTP after failed resend", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const addresses = Array.from({ length: 7 }, (_, i) => ethers.getAddress(ethers.toBeHex(i + 1, 20)));
  const codes = new Map();
  let time = Date.now();
  let failMail = false;
  const service = createService({ db, env: {}, now: () => time,
    chain: { accounts: async () => addresses, reservedForRegistration: async address => address === addresses[4] },
    deliver: async (email, title, details, code) => {
      if (failMail) throw Error("SMTP unavailable");
      codes.set(email, code);
    } });
  const names = ["firstuser", "seconduser"];
  const signups = await Promise.all(names.map(username => service("register", {
    username, email: username + "@gmail.com", displayName: username, password: "test-password"
  }, null, "local")));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users").get().n, 0);
  time += 61_000;
  failMail = true;
  await assert.rejects(service("resend", { id: signups[0].id }, null, "local"), /Không gửi được OTP/);
  const results = await Promise.all(signups.map(({ id }, i) => service("verify",
    { id, code: codes.get(names[i] + "@gmail.com") }, null, "local")));
  assert.deepEqual(results.map(user => user.address).sort(), addresses.slice(5).sort());
  assert.ok(results.every(user => !user.admin));
  await assert.rejects(service("register", { username: "another", email: "another@gmail.com", displayName: "Another",
    password: "test-password" }, null, "local"), /hết ví/);
  assert.equal(codes.has("another@gmail.com"), false);
});

test("HTTP gateway allows reads only and rejects cross-origin requests", async t => {
  const server = createServer(middleware(() => ({}), { send: () => "0x7a69" }));
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  const rpc = (method, headers = {}) => fetch("http://127.0.0.1:" + server.address().port + "/api/read", {
    method: "POST", headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ id: 1, method, params: [] }),
  });
  assert.equal((await (await rpc("eth_chainId")).json()).result, "0x7a69");
  assert.equal((await rpc("eth_sendTransaction")).status, 403);
  assert.equal((await rpc("eth_call", { Origin: "https://other.example" })).status, 403);
});

test("public HTTPS origin works through a loopback proxy", async t => {
  const origin = "https://securetoken.example";
  const server = createServer(middleware(() => ({ clientId: "web-client" }), {}, origin));
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/api/google-config";
  const call = origin => fetch(url, { method: "POST", body: "{}",
    headers: { "Content-Type": "application/json", Origin: origin } });
  assert.equal((await (await call(origin)).json()).clientId, "web-client");
  assert.equal((await call("https://another.example")).status, 403);
  assert.equal((await call("http://securetoken.example")).status, 403);
});
