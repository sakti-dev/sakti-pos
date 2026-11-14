import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { fileRoutes } from "filesystem-routing/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  build: {
    assetsInlineLimit: 0,
    target: "esnext",
  },
  // Turnkey client mode: no index.html and no mount file — the plugin generates
  // the entries around src/App.tsx (wrapped in src/Document.tsx) and `vite build`
  // prerenders the shell into a purely static dist/client.
  plugins: [
    // `extensions` makes @solidjs/vite-plugin also compile the `?pick=` route
    // modules the fileRoutes plugin emits (their ids end in a query string).
    // add `ssr: true` for streaming SSR
    solid({ diagnostics: true, extensions: [".jsx", ".tsx"], start: true }),
    fileRoutes({ types: true }),
    tailwindcss(),
  ],
  server: {
    port: 3000,
    // dev only: the API Worker runs separately (`bun run dev` in apps/api);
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
