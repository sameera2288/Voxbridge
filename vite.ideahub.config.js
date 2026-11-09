import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  root: fileURLToPath(new URL("./public/ideahub", import.meta.url)),
  clearScreen: false,
  plugins: [
    {
      name: "ideahub-dev-preview-flag",
      transformIndexHtml() {
        return [
          {
            tag: "script",
            children: "window.IDEAHUB_DEV_PREVIEW = true;",
            injectTo: "head",
          },
        ];
      },
    },
  ],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
        changeOrigin: false,
      },
    },
  },
});
