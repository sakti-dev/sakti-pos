import tailwindcss from "@tailwindcss/vite";
import { fileRoutes } from "filesystem-routing/vite";
import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite";

// Turnkey client mode: no index.html and no mount file — the plugin generates
// the entries around src/App.tsx (wrapped in src/Document.tsx) and prerenders
// a static shell into dist/client. The hotspot worker's ASSETS binding then
// serves that tree: / → landing.html, /console/* → the console SPA.
export default defineConfig({
  base: "/console/",
  plugins: [
    solid({ start: true, extensions: [".jsx", ".tsx"], diagnostics: true }),
    fileRoutes({ types: true }),
    tailwindcss(),
  ],
  server: {
    port: 3001,
    proxy: {
      "/console/api": "http://localhost:8787",
    },
  },
  build: {
    target: "esnext",
    assetsInlineLimit: 0,
  },
});
