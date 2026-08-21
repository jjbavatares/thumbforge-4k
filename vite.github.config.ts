import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "github-pages",
  base: "./",
  publicDir: "../public",
  plugins: [
    react(),
    {
      name: "github-pages-nojekyll",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: ".nojekyll", source: "" });
      },
    },
  ],
  build: {
    outDir: "../docs",
    emptyOutDir: true,
  },
});
