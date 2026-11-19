import { createRouter } from "@solidjs/router";
import { fileRoutes } from "@solidjs/router/fs";
import { pageRoutes } from "virtual:file-routes";

// base /console — the SPA lives under hotspot.hieka.id/console/*
export const Router = createRouter({
  routes: fileRoutes(pageRoutes),
  base: "/console",
});
