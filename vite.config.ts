import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `--mode single` builds one JavaScript file so scripts/single-file.mjs can inline it into one HTML page.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: "./",
  build:
    mode === "single"
      ? { outDir: "dist-single", assetsInlineLimit: Infinity, rolldownOptions: { output: { inlineDynamicImports: true } } }
      : {},
}));
