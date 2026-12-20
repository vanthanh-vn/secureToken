import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { ethers } from "ethers";
import { createRequire } from "node:module";
import { resolve } from "node:path";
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
  const handle = createService({ db, chain, env, now: () => time,
    deliver: (to, title, details, code) => mail.push({ to, title, details, code }) });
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
  const attempts = await Promise.allSettled([confirm(), confirm()]);
  assert.equal(attempts.filter(a => a.status === "fulfilled").length, 1);
  assert.equal(await token.balanceOf(user.address), ethers.parseEther("1.25"));

  await call("write", { method: "approve", args: [user.address, "100"] }, admin.token);
  const delegated = await call("transfer", { from: admin.address, to: addresses[2], amount: "0.0000000000000001" }, user.token);
  assert.equal(mail.at(-1).to, "newuser@gmail.com");
  await verify(delegated, user.token);
  assert.equal(await token.balanceOf(addresses[2]), 100n);
  assert.equal(await token.allowance(admin.address, user.address), 0n);

  advance();
  const aborted = await call("transfer", order, admin.token);
  await call("cancel", { id: aborted.id }, admin.token);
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
  time += 1800001;
  await assert.rejects(call("transfer", order, admin.token), /Phiên/);
});

test("Google signup verifies Gmail by OTP and returns the same wallet on later login", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const profile = { sub: "google-account-id", email: "demo.user@gmail.com", name: "Minh An", email_verified: true };
  const addresses = Array.from({length: 6}, (_, index) => ethers.getAddress(ethers.toBeHex(index + 1, 20)));
  let code;
  const service = createService({ db, env: { GOOGLE_CLIENT_ID: "test-client", ADMIN_EMAIL: ADMIN },
    chain: { accounts: async () => addresses, privileged: async () => false },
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
    chain: { accounts: async () => addresses, privileged: async address => address === addresses[4] },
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
