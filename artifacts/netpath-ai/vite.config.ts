import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

const requestedPort = Number(process.env.PORT ?? 5173);
const port =
  Number.isInteger(requestedPort) && requestedPort > 0 ? requestedPort : 5173;

const basePath = process.env.BASE_PATH ?? "/";

// The API server runs separately in development. Replit's router used to
// forward `/api` to it; outside Replit the Vite dev/preview server proxies it.
const apiProxyTarget =
  process.env.API_PROXY_TARGET ?? "http://localhost:8080";

const proxy = {
  "/api": {
    target: apiProxyTarget,
    changeOrigin: true,
  },
};

export default defineConfig({
  base: basePath,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
    proxy,
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
    proxy,
  },
});
