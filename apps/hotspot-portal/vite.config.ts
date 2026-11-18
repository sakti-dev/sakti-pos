import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { fileRoutes } from "filesystem-routing/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  build: {
    assetsInlineLimit: 0,
    target: "esnext",
    // both variants build to dist/client; the router layout (login.html at
    // the root, hotspot-flash ready) is assembled by scripts/build-router.mts
    // into dist/router — the turnkey client environment pins its own outDir
  },
  plugins: [
    solid({ diagnostics: true, extensions: [".jsx", ".tsx"], start: true }),
    fileRoutes({ types: true }),
    tailwindcss(),
  ],
  server: {
    port: 3000,
    // dev only: the API Worker runs separately (bun run dev in hotspot-api);
    // in production the same Worker serves both /api and this SPA
    proxy: {
      "/api": "http://localhost:8787",
    },
  },
  test: {
    environment: "jsdom",
    globals: false,
    // if you have few tests, try commenting this
    // out to improve performance:
    isolate: false,
    setupFiles: ["./vitest-setup.ts"],
  },
});
