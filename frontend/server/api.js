import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { ethers } from "ethers";
import nodemailer from "nodemailer";
import { OAuth2Client } from "google-auth-library";
import { createService, ApiError } from "./service.js";
import { createChain } from "./chain.js";
import * as data from "../../scripts/data.mjs";

export function gmailDelivery(env) {
  const user = env.GMAIL_USER || env.ADMIN_EMAIL;
  const pass = env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  const smtp = nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass },
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
  });
  return async (to, title, details, code) => {
    if (!pass) throw new ApiError("Chưa cấu hình GMAIL_APP_PASSWORD trong .securetoken/config.env.", 503);
    const result = await smtp.sendMail({
      from: { name: "SecureToken", address: user }, to,
      subject: "SecureToken • " + title,
      text: [title, details, "", "Mã OTP: " + code, "Mã chỉ dùng một lần, có hiệu lực trong 5 phút.",
        "Chỉ nhập mã nếu bạn đã yêu cầu và thông tin trên chính xác. Không chia sẻ mã với người khác."].join("\n"),
    });
    if (!result.accepted.length) throw new Error("Email rejected");
  };
}

const readMethods = new Set(["eth_chainId", "eth_getCode", "eth_call", "eth_getLogs",
  "eth_getBalance", "eth_getBlockByNumber", "eth_blockNumber", "eth_getTransactionReceipt",
  "eth_getTransactionByHash"]);

export function middleware(handle, provider, publicOrigin) {
  return async (req, res, next) => {
    if (!req.url.startsWith("/api/")) return next();
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    try {
      if (req.method !== "POST" || !req.headers["content-type"]?.startsWith("application/json") ||
          (req.headers.origin && req.headers.origin !== (publicOrigin || "http://" + req.headers.host))) {
        throw new ApiError("Yêu cầu không hợp lệ.", 403);
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > 65536) throw new ApiError("Yêu cầu quá lớn.", 413);
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const action = req.url.slice(5);
      if (action === "read") {
        // The browser never gets a general-purpose proxy to unlocked Hardhat accounts.
        const read = async ({ id, method, params }) => {
          if (!readMethods.has(method) || !Array.isArray(params)) throw new ApiError("RPC bị chặn.", 403);
          try {
            return { id, jsonrpc: "2.0", result: await provider.send(method, params) };
          } catch {
            return { id, jsonrpc: "2.0", error: { code: -32000, message: "Không đọc được blockchain." } };
          }
        };
        res.end(JSON.stringify(Array.isArray(body) ? await Promise.all(body.map(read)) : await read(body)));
        return;
      }
      const key = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      const result = await handle(action, body, key, req.socket.remoteAddress);
      res.end(JSON.stringify(result));
    } catch (err) {
      res.statusCode = err instanceof ApiError ? err.status : 500;
      const reason = err.reason || err.revert?.name;
      res.end(JSON.stringify({ error: err instanceof ApiError ? err.message :
        reason || "Không thể xử lý yêu cầu. Kiểm tra kết nối blockchain và cấu hình máy chủ." }));
    }
  };
}

// Select the OAuth audience once at startup, from server configuration.
// Both the button and ID token verification use the same selected client.
export function googleClientIdForServer(env, publicOrigin) {
  const shared = env.GOOGLE_CLIENT_ID?.trim() || "";
  return publicOrigin ? shared : env.GOOGLE_LOCAL_CLIENT_ID?.trim() || shared;
}

export function installApi(server, publicOrigin) {
  const dir = data.dataDir();
  const release = data.acquireDataLock(dir);
  try {
    configureApi(server, publicOrigin, dir);
    server.httpServer?.once("close", release);
  } catch (error) { release(); throw error; }
}

function configureApi(server, publicOrigin, dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = name => resolve(dir, name);
  const config = file("config.env");
  const env = { ...(existsSync(config) ? parseEnv(readFileSync(config, "utf8")) : {}), ...process.env };
  env.GOOGLE_CLIENT_ID = googleClientIdForServer(env, publicOrigin);
  const artifact = JSON.parse(readFileSync("src/contracts/SecureToken.json", "utf8"));
  const provider = new ethers.JsonRpcProvider(env.RPC_URL || "http://127.0.0.1:8545", undefined, { cacheTimeout: -1 });
  const keyFile = file("authority.key");
  const authority = existsSync(keyFile) ? new ethers.Wallet(readFileSync(keyFile, "utf8").trim()) : null;
  const db = new DatabaseSync(file("accounts.sqlite"));
  const chain = createChain(provider, artifact, authority);
  const google = new OAuth2Client();
  const verifyGoogle = async credential => {
    try {
      const ticket = await google.verifyIdToken({ idToken: credential, audience: env.GOOGLE_CLIENT_ID });
      return ticket.getPayload();
    } catch {
      throw new ApiError("Google chưa xác nhận được tài khoản. Vui lòng chọn lại tài khoản Google.");
    }
  };
  const handle = createService({ db, chain, env, deliver: gmailDelivery(env), verifyGoogle });
  server.middlewares.use(middleware(handle, provider, publicOrigin));
  server.httpServer?.once("close", () => { db.close(); provider.destroy(); });
}
