import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { installApi } from "./server/api.js";

export default defineConfig({
  plugins: [react(), {
    name: "securetoken-api",
    configureServer: installApi,
    configurePreviewServer: installApi,
  }],
  server: { port: 5173, host: "localhost", cors: false },
  preview: { host: "localhost", cors: false },
});
