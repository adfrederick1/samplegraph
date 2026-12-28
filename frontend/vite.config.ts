import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const defaults = JSON.parse(
  readFileSync(resolve(__dirname, "../shared/defaults.json"), "utf8"),
) as { sidecarPort: number; viteDevPort: number };

export default defineConfig({
  plugins: [react()],
  server: {
    port: defaults.viteDevPort,
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${defaults.sidecarPort}`,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
  },
});