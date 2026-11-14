import { aot } from "elysia/plugin/aot/esbuild";
import * as esbuild from "esbuild";

// Compiles Elysia route handlers for workerd at build time (no runtime compile
// overhead in the deployed Worker). Settings per
// https://next.elysiajs.com/integrations/cloudflare-worker/
await esbuild.build({
  bundle: true,
  conditions: ["workerd", "worker", "browser", "import"],
  entryPoints: ["src/index.ts"],
  external: ["node:*", "cloudflare:*"],
  format: "esm",
  outfile: "dist/worker.js",
  platform: "browser",
  plugins: [aot("src/index.ts", { target: "workerd" })],
  target: "esnext",
});
