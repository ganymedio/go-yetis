import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  base: "",
  plugins: [
    {
      name: "strip-crossorigin",
      transformIndexHtml(html) {
        return html.replaceAll(" crossorigin", "");
      },
    },
  ],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    modulePreload: false,
    rollupOptions: {
      input: {
        background: resolve("src/background.ts"),
        popup: resolve("src/popup.html"),
        options: resolve("src/options.html"),
      },
      output: {
        format: "es",
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: "assets/[name][extname]",
      },
    },
  },
});
