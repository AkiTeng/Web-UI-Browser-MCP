import path from "node:path";
import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

export default defineConfig({
  plugins: [preact()],
  resolve: {
    alias: {
      react: "preact/compat",
      "react-dom": "preact/compat",
      "react/jsx-runtime": "preact/jsx-runtime",
      "react/jsx-dev-runtime": "preact/jsx-runtime",
      "liquid-glass-react": path.resolve(
        "/Users/aki/Aki/Web UI Browser MCP/参考/liquid-glass-react-master/src/index.tsx",
      ),
    },
  },
  build: {
    outDir: "demo",
    emptyOutDir: false,
    copyPublicDir: false,
    lib: {
      entry: "src/glass-button/main.jsx",
      formats: ["iife"],
      name: "WebUiGlassButtonDemo",
      fileName: () => "glass-button.js",
    },
    rollupOptions: {
      external: [],
    },
  },
});
