import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { parseEnv } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { makeBackup, restoreBackup, verifyBackup } from "./backup.mjs";
import { acquireDataLock, root, privateLocation } from "./data.mjs";
import local from "../blockchain/scripts/local-node.js";
import { createChain } from "../frontend/server/chain.js";
import { createService } from "../frontend/server/service.js";

const { Wallet } = createRequire(new URL("../frontend/package.json", import.meta.url))("ethers");
test("cold restore retains account login, transfer receipt, balance, freeze note and admin audit", async t => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "securetoken-recovery-"));
  const source = path.join(work, "original"), backup = path.join(work, "backup"), restored = path.join(work, "restored");
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, "config.env"), "ADMIN_EMAIL=fixtureadmin@gmail.com\nADMIN_PASSWORD=fixture-password\n");
  let node, db, handle, otp;
  async function start(dir) {
    const metadata = path.join(work, "contract.json");
    node = await local.startLocalNode(dir, 0, metadata);
    const chain = createChain(node.provider, JSON.parse(fs.readFileSync(metadata, "utf8")),
      new Wallet(fs.readFileSync(path.join(dir, "authority.key"), "utf8").trim()));
    db = new DatabaseSync(path.join(dir, "accounts.sqlite"));
    handle = createService({ db, chain, env: parseEnv(fs.readFileSync(path.join(dir, "config.env"), "utf8")),
      deliver: async (_to, _subject, _body, code) => { otp = code; } });
  }
  async function stop() {
    db?.close(); db = null;
    if (node) { await node.close(); node = null; }
  }
  t.after(async () => {
    await stop();
    if (path.dirname(work) === path.resolve(os.tmpdir()) && path.basename(work).startsWith("securetoken-recovery-")) {
      fs.rmSync(work, { recursive: true, force: true, maxRetries: 4 });
    }
  });
  const call = (action, body, token) => handle(action, body, token, "test");
  const verify = (challenge, token) => call("verify", { id:challenge.id, code:otp }, token);
  const login = async username => verify(await call("login", {username, password:"fixture-password"}));
  await start(source);
  const a = await login("admin");
  const u = await verify(await call("register", { username:"walletuser", displayName:"Wallet User",
    email:"walletuser@gmail.com", password:"fixture-password" }));
  const order = await call("transfer", {to:u.address, amount:"1.25"}, a.token);
  const tx = await verify(order, a.token);
  const frozen = await call("write", {method:"freezeAccount",args:[u.address,"1"],note:"Ghi chú phục hồi"}, a.token);
  await assert.rejects(makeBackup(source, backup), /đang được sử dụng/);
  await stop();
  const releaseWeb = acquireDataLock(source);
  try { await assert.rejects(makeBackup(source, backup), /đang được sử dụng/); } finally { releaseWeb(); }
  await assert.rejects(makeBackup(source, path.join(source, "nested")), /ngoài thư mục nguồn/);
  const publicPath = path.join(root, "frontend", "public", "backup-test");
  assert.throws(() => privateLocation(publicPath), /ngoài thư mục web/);
  await assert.rejects(makeBackup(source, publicPath), /ngoài thư mục web/);
  await makeBackup(source, backup);
  assert.equal((await verifyBackup(backup)).format, 1);
  await assert.rejects(restoreBackup(backup, path.join(root, "frontend", "dist", "recovered-test")), /ngoài thư mục web/);
  await restoreBackup(backup, restored);
  await assert.rejects(restoreBackup(backup, restored), /đã tồn tại/);
  await start(restored);
  const recovered = await login("walletuser");
  assert.equal(recovered.address, u.address);
  assert.equal(await node.token.balanceOf(u.address), 1250000000000000000n);
  assert.equal((await node.provider.getTransactionReceipt(tx.hash)).status, 1);
  const admin = await login("admin");
  const [record] = (await call("transfer-history", {}, admin.token)).requests;
  assert.equal(record.hash, tx.hash);
  assert.equal(record.status, "confirmed");
  const detail = await call("admin-wallet-detail", { address:u.address }, admin.token);
  assert.equal(detail.freeze.note, "Ghi chú phục hồi");
  assert.equal(detail.freeze.hash, frozen.hash);
  assert.equal((await call("admin-audit", {}, admin.token)).entries[0].hash, frozen.hash);
  fs.appendFileSync(path.join(backup, "data/config.env"), "# altered");
  const bad = path.join(work, "bad");
  await assert.rejects(restoreBackup(backup, bad), /SHA-256/);
  assert.equal(fs.existsSync(bad), false);
  // A deployed chain with an empty index must not be reopened as a fresh chain.
  const current = path.join(source, "chain", "CURRENT");
  fs.writeFileSync(current, "MANIFEST-99999999\n");
  await assert.rejects(local.startLocalNode(source, 0, path.join(work, "contract.json")), /Thiếu chỉ mục/);
  await assert.rejects(makeBackup(source, bad), /Thiếu chỉ mục/);
  assert.equal(fs.readFileSync(current, "utf8"), "MANIFEST-99999999\n");
  assert.equal(fs.existsSync(bad), false);
});
