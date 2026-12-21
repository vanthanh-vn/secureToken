import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { installApi } from "./server/api.js";

// Google Identity Services recommends this referrer policy for HTTP localhost.
const localServer = {
  host: "localhost",
  port: 5173,
  strictPort: true,
  cors: false,
  headers: {
    "Referrer-Policy": "no-referrer-when-downgrade",
    "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  },
};

export default defineConfig({
  plugins: [react(), {
    name: "securetoken-api",
    configureServer: installApi,
    configurePreviewServer: installApi,
  }],
  server: localServer,
  preview: localServer,
  build: {
    rollupOptions: {
      output: { manualChunks: { ethers: ["ethers"], react: ["react", "react-dom"] } },
    },
  },
});
