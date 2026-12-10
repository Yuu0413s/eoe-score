import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // 本番では同じドメインの /api/* が API の Worker に届く。
    // 開発中も同じ形にするため、/api を wrangler dev（既定のポート 8787）に中継する
    proxy: {
      "/api": "http://localhost:8787",
    },
  },
});
