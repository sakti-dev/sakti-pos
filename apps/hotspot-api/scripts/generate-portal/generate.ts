#!/usr/bin/env bun
/**
 * Render the native RouterOS portal pages for a tenant (Phase B, §8):
 * alogin.html, status.html, error.html, redirect.html, logout.html and
 * css/theme.css, laid out for the router's hotspot dir (Task 14 pushes the
 * whole output dir next to the SPA's login.html + assets/).
 *
 * Usage: bun scripts/generate-portal/generate.ts \
 *          --name "Warmindo Titik Temu" [--accent "#0a7d33"] [--out <dir>]
 *
 * Every $(...) RouterOS template var in the output is substituted by the
 * router at serve time — the generator must never touch them.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  type PortalBranding,
  renderAlogin,
  renderError,
  renderLogout,
  renderRedirect,
  renderStatus,
} from "./pages";
import { renderThemeCss } from "./theme";

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i !== -1 && args[i + 1] !== undefined ? args[i + 1] : undefined;
};

const name = flag("name");
if (!name) {
  console.error('required: --name "<tenant name>"');
  process.exit(1);
}
const branding: PortalBranding = {
  name,
  accent: flag("accent"),
};
const outDir = path.resolve(
  flag("out") ?? path.join(process.cwd(), "portal-dist")
);

const pages: Record<string, string> = {
  "alogin.html": renderAlogin(branding),
  "status.html": renderStatus(branding),
  "error.html": renderError(branding),
  "redirect.html": renderRedirect(branding),
  "logout.html": renderLogout(branding),
};

mkdirSync(path.join(outDir, "css"), { recursive: true });
for (const [file, html] of Object.entries(pages)) {
  writeFileSync(path.join(outDir, file), html);
}
writeFileSync(path.join(outDir, "css", "theme.css"), renderThemeCss(branding));

for (const file of [...Object.keys(pages), "css/theme.css"]) {
  console.log(`  ${file}`);
}
console.log(`portal pages for ${branding.name} → ${outDir}`);
