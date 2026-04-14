import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

export default defineConfig({
  plugins: [preact()],
  build: {
    outDir: "extension",
    emptyOutDir: false,
    copyPublicDir: false,
    lib: {
      entry: "src/floating-ui/main.jsx",
      formats: ["iife"],
      name: "WebUiFloatingInspector",
      fileName: () => "floating-ui.js",
    },
    rollupOptions: {
      external: [],
    },
  },
});
