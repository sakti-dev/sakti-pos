import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Served by the hotspot worker's ASSETS binding under /admin/* — base must
// match so built asset URLs resolve.
export default defineConfig({
  base: "/console/",
  build: { outDir: "dist", target: "esnext" },
  plugins: [
    solid({ diagnostics: true, extensions: [".jsx", ".tsx"], start: true }),
    tailwindcss(),
  ],
  server: {
    port: 3001,
    proxy: {
      // dev: hotspot worker (`bun run dev` in hotspot-api) serves /admin/api/*
      "/admin/api": "http://localhost:8787",
    },
  },
});
