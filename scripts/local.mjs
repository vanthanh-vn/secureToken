import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { parseEnv } from "node:util";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import * as data from "./data.mjs";

const { root, dataDir } = data;
const dir = dataDir();
const frontend = path.join(root, "frontend");
const blockchain = path.join(root, "blockchain");
const webRequire = createRequire(path.join(frontend, "package.json"));
const chainRequire = createRequire(path.join(blockchain, "package.json"));
const config = path.join(dir, "config.env");
const env = { ...(fs.existsSync(config) ? parseEnv(fs.readFileSync(config, "utf8")) : {}), ...process.env };
const rpc = "http://127.0.0.1:8545";
const web = "http://localhost:5173";

function prerequisites() {
  if (Number(process.versions.node.split(".")[0]) < 24) throw new Error("Cần Node.js 24 trở lên.");
  for (const [require, name, cwd] of [[webRequire, "vite", "frontend"], [chainRequire, "hardhat", "blockchain"], [chainRequire, "ganache", "blockchain"]]) {
    try { require.resolve(name); } catch { throw new Error(`Thiếu thư viện ${name}. Chạy npm --prefix ${cwd} ci.`); }
  }
  if (env.RPC_URL && !["http://localhost:8545",rpc].includes(env.RPC_URL.replace(/\/$/, ""))) {
    throw new Error("Lệnh chạy cục bộ cần RPC_URL=http://127.0.0.1:8545.");
  }
}
function mailConfig() {
  const issues = [];
  if (!/^[^\s@]+@gmail\.com$/i.test(env.ADMIN_EMAIL || "")) issues.push("ADMIN_EMAIL");
  if ((env.ADMIN_PASSWORD || "").length < 8) issues.push("ADMIN_PASSWORD (tối thiểu 8 ký tự)");
  if (!/^[^\s@]+@gmail\.com$/i.test(env.GMAIL_USER || env.ADMIN_EMAIL || "")) issues.push("GMAIL_USER");
  if ((env.GMAIL_APP_PASSWORD || "").replace(/\s/g, "").length !== 16) issues.push("GMAIL_APP_PASSWORD (16 ký tự)");
  return issues;
}
async function portFree(host, port) {
  await new Promise((ok, fail) => {
    const probe = net.createServer();
    probe.once("error", () => fail(new Error(`Cổng ${host}:${port} đang bận hoặc không thể mở. Kiểm tra tiến trình đang chạy.`)));
    probe.listen(port, host, () => probe.close(ok));
  });
}
async function jsonPost(url, body) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(4000) });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.json();
}
async function rpcCall(method, params) {
  const response = await jsonPost(rpc, { jsonrpc: "2.0", id: 1, method, params });
  if (response.error) throw new Error("Node từ chối " + method);
  return response.result;
}
async function doctor() {
  let failures = 0;
  async function check(label, run, hint) {
    try { await run(); console.log("[OK]", label); }
    catch { failures++; console.log("[LỖI]", label, "—", hint); }
  }
  await check("Node.js và thư viện", prerequisites, "Kiểm tra Node.js 24, npm ci trong frontend và blockchain, cùng RPC_URL cục bộ.");
  const issues = mailConfig();
  await check("Cấu hình đăng nhập và Gmail", () => { if (issues.length) throw new Error(); }, "Kiểm tra " + issues.join(", ") + " trong config.env.");
  if (!env.GOOGLE_LOCAL_CLIENT_ID && !env.GOOGLE_CLIENT_ID) console.log("[TÙY CHỌN] Chưa cấu hình đăng nhập Google.");
  await check("SQLite", async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(path.join(dir, "accounts.sqlite"), { readOnly: true });
    try {
      const tables = db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE type='table' AND name IN ('users','transfer_requests')").get();
      if (tables.n !== 2 || db.prepare("PRAGMA quick_check").get().quick_check !== "ok") throw new Error();
    }
    finally { db.close(); }
  }, "Kiểm tra accounts.sqlite trong thư mục dữ liệu. Máy mới cần chạy npm start lần đầu.");
  await check("RPC cục bộ", async () => { if (Number(await rpcCall("eth_chainId", [])) !== 31337) throw new Error(); }, "Khởi chạy npm start và kiểm tra cổng 8545.");
  await check("Mạng, hợp đồng SEC và khóa ký OTP", async () => {
    const { Wallet, Interface } = webRequire("ethers");
    const saved = JSON.parse(fs.readFileSync(path.join(dir, "deployment.json"), "utf8"));
    const frontendArtifact = JSON.parse(fs.readFileSync(path.join(frontend, "src/contracts/SecureToken.json"), "utf8"));
    const iface = new Interface(saved.abi);
    const authority = new Wallet(fs.readFileSync(path.join(dir, "authority.key"), "utf8").trim());
    const genesis = await rpcCall("eth_getBlockByNumber", ["0x0", false]);
    const output = await rpcCall("eth_call", [{ to: saved.address, data: iface.encodeFunctionData("otpAuthority") }, "latest"]);
    if (genesis.hash !== saved.genesis || saved.address !== frontendArtifact.address || saved.chainId !== frontendArtifact.chainId ||
      iface.decodeFunctionResult("otpAuthority", output)[0] !== authority.address) throw new Error();
  }, "Kiểm tra node và khôi phục deployment.json, chain, authority.key từ cùng bản sao.");
  await check("Web và API cục bộ", async () => {
    const [config, block] = await Promise.all([
      jsonPost(web + "/api/google-config", {}),
      jsonPost(web + "/api/read", { jsonrpc: "2.0", id: 1, method: "eth_getBlockByNumber", params: ["0x0", false] }),
    ]);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, "deployment.json"), "utf8"));
    if (typeof config.clientId !== "string" || !saved.genesis || block.result?.hash !== saved.genesis) throw new Error();
  }, "Kiểm tra cổng 5173 và cửa sổ npm start.");
  if (process.argv.includes("--smtp")) {
    await check("Đăng nhập SMTP Gmail", async () => {
      const smtp = webRequire("nodemailer").createTransport({ host: "smtp.gmail.com", port: 465, secure: true,
        auth: { user: env.GMAIL_USER || env.ADMIN_EMAIL, pass: env.GMAIL_APP_PASSWORD?.replace(/\s/g, "") }, connectionTimeout: 8000,
        greetingTimeout: 8000, socketTimeout: 8000 });
      try { await smtp.verify(); } finally { smtp.close(); }
    }, "Kiểm tra Internet và mật khẩu ứng dụng Gmail.");
  }
  if (failures) process.exitCode = 1;
}
async function start() {
  prerequisites();
  await Promise.all([portFree("127.0.0.1", 8545), portFree("localhost", 5173)]);
  const issues = mailConfig();
  if (issues.length) throw new Error("Cần cấu hình " + issues.join(", ") + " trong " + config);
  const hardhat = chainRequire.resolve("hardhat/internal/cli/bootstrap.js");
  const compiled = spawnSync(process.execPath, [hardhat, "compile"], { cwd: blockchain, stdio: "inherit" });
  if (compiled.status !== 0) throw new Error("Biên dịch hợp đồng thất bại.");
  const { startLocalNode } = chainRequire("./scripts/local-node");
  const node = await startLocalNode(dir);
  let server;
  try {
    process.chdir(frontend);
    const { startWeb } = await import("../frontend/server/local-web.js");
    server = await startWeb();
  } catch (error) { await node.close(); throw error; }
  console.log("SecureToken đã sẵn sàng:", web, "\nThư mục dữ liệu:", dir, "\nNhấn Ctrl+C để dừng web và node.");
  let stopping = false;
  async function stop() {
    if (stopping) return;
    stopping = true;
    try { await server.close(); } finally { await node.close(); }
  }
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  // Allows a parent process to request the same orderly shutdown as Ctrl+C.
  process.on("message", message => { if (message === "stop") stop().finally(() => process.disconnect?.()); });
}
try {
  if (process.argv[2] === "doctor") await doctor();
  else if (process.argv[2] === "start") await start();
  else throw new Error("Dùng npm start hoặc npm run doctor.");
} catch (error) { console.error(error.message); process.exitCode = 1; }
