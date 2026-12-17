import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
      "@learntube/shared": resolve(__dirname, "../../packages/shared/src/index.ts")
    }
  },
  build: {
    outDir: "dist",
    emptyOutDir: false,
    sourcemap: false,
    lib: {
      entry: resolve(__dirname, "src/content/youtube.ts"),
      name: "LearnTubeYouTubeDetector",
      formats: ["iife"],
      fileName: () => "content/youtube.js"
    }
  }
});
