import { defineConfig } from "vite";

export default defineConfig({
  build: {
    outDir: "out",
    emptyOutDir: false,
    rollupOptions: {
      input: "src/sw.ts",
      output: {
        entryFileNames: "sw.js",
        format: "iife",
        inlineDynamicImports: true,
      },
    },
  },
});
