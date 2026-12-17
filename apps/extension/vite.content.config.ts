import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const currentDir = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": resolve(currentDir, "src"),
      "@learntube/shared": resolve(currentDir, "../../packages/shared/src/index.ts")
    }
  },
  build: {
    outDir: "dist",
    emptyOutDir: false,
    sourcemap: false,
    lib: {
      entry: resolve(currentDir, "src/content/youtube.ts"),
      name: "LearnTubeYouTubeDetector",
      formats: ["iife"],
      fileName: () => "content/youtube.js"
    }
  }
});
