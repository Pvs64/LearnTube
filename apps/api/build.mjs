import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const currentDir = dirname(fileURLToPath(import.meta.url));

await build({
  entryPoints: [resolve(currentDir, "src/server.ts")],
  outfile: resolve(currentDir, "dist/server.js"),
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  sourcemap: true,
  packages: "external",
  alias: {
    "@learntube/shared": resolve(currentDir, "../../packages/shared/src/index.ts")
  }
});
