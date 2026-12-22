import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import express from "express";
import ngrok from "@ngrok/ngrok";
import { installApi } from "./api.js";
import * as data from "../../scripts/data.mjs";

async function start() {
  const file = resolve(data.dataDir(), "config.env");
  const config = { ...(existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {}), ...process.env };
  if (!config.NGROK_AUTHTOKEN?.trim()) {
    throw new Error("Điền NGROK_AUTHTOKEN trong .securetoken/config.env rồi chạy lại npm run public.");
  }
  const dist = resolve("dist");
  if (!existsSync(resolve(dist, "index.html"))) throw new Error("Hãy chạy npm run build trước.");
  const app = express();
  app.disable("x-powered-by");
  let ready = false;
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    if (!ready) return res.sendStatus(503);
    next();
  });
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  let listener;
  try {
    listener = await ngrok.forward({ addr: "127.0.0.1:" + server.address().port,
      authtoken: config.NGROK_AUTHTOKEN.trim(), schemes: ["https"] });
    const endpoint = new URL(listener.url());
    if (endpoint.protocol !== "https:") throw new Error("ngrok chưa cấp địa chỉ HTTPS.");
    installApi({ middlewares: app, httpServer: server }, endpoint.origin);
    app.use(express.static(dist, { dotfiles: "deny", redirect: false }));
    ready = true;
    console.log("Mở SecureToken tại", endpoint.origin);
    console.log("Authorized JavaScript origins cho Google OAuth:", endpoint.origin);
  } catch (error) {
    if (listener) await listener.close();
    server.close();
    throw error;
  }
  const stop = async () => {
    ready = false;
    await listener.close();
    server.close();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

start().catch(error => {
  // SDK errors may contain authentication details. Only show our setup errors
  // or the provider's public error code.
  const code = String(error.message).match(/ERR_NGROK_\d+/)?.[0];
  const setup = /^(Điền NGROK_AUTHTOKEN|Hãy chạy npm run build|ngrok chưa cấp)/.test(error.message);
  console.error(setup ? error.message : "Không mở được web công khai. Kiểm tra kết nối, authtoken và trạng thái ngrok." + (code ? " " + code : ""));
  process.exitCode = 1;
});
