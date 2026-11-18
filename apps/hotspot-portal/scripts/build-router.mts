#!/usr/bin/env bun
/**
 * Build the router-hosted portal variant (Phase B, design S8):
 *   1. `vite build --mode router` -> plain static bundle in dist/client
 *   2. lay the router variant out into dist/router (login.html at the root)
 *   3. inject the RouterOS var-capture script into the shell
 *   4. print the total size and enforce the ~1.5 MB flash budget (design S8)
 *
 * The $(...) RouterOS template syntax is added AFTER the bundler ran, so no
 * bundler or env-var logic can ever touch it - the router substitutes the
 * vars textually when it serves the file to a captive guest.
 */
import { execSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const appDir = path.resolve(import.meta.dir, "..");
const buildDir = path.join(appDir, "dist", "client");
const outDir = path.join(appDir, "dist", "router");

execSync("bunx vite build --mode router", { cwd: appDir, stdio: "inherit" });

// lay the router variant out into its own dir: only what a captive guest
// needs - no ssr build, no vite manifest
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
cpSync(path.join(buildDir, "assets"), path.join(outDir, "assets"), {
  recursive: true,
});
for (const file of ["favicon.ico"]) {
  const src = path.join(buildDir, file);
  if (existsSync(src)) {
    cpSync(src, path.join(outDir, file));
  }
}

const shell = readFileSync(path.join(buildDir, "index.html"), "utf-8");

// RouterOS-injected guest context (captive intercept serves login.html):
// linkOrig carries the URL the guest originally requested - for the printed
// QR that is http://<router>/login?p=..&sig=.., which the SPA parses into
// the claim flow (see src/lib/hotspot-injection.ts).
const capture = `<script>/* RouterOS hotspot template vars */window.HOTSPOT={loginOnly:"$(link-login-only)",linkOrig:"$(link-orig)",error:"$(error)"};</script>`;
if (!shell.includes("</head>")) {
  throw new Error("router shell: no </head> to inject before");
}
writeFileSync(
  path.join(outDir, "login.html"),
  shell.replace("</head>", `${capture}</head>`)
);

const dirSize = (dir: string): number => {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    total += entry.isDirectory() ? dirSize(p) : statSync(p).size;
  }
  return total;
};

/** Relative file list (sorted) with sizes — the machine-readable output the
 * worker's portal-bundle fixture build consumes (dist/router-manifest.json,
 * sibling of router/ so it never rides the router upload itself). */
const listFiles = (
  dir: string,
  prefix = ""
): { path: string; size: number }[] => {
  const files: { path: string; size: number }[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...listFiles(path.join(dir, entry.name), rel));
    } else {
      files.push({
        path: rel,
        size: statSync(path.join(dir, entry.name)).size,
      });
    }
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
};

const files = listFiles(outDir);
writeFileSync(
  path.join(appDir, "dist", "router-manifest.json"),
  `${JSON.stringify({ files, totalSize: dirSize(outDir) }, null, 2)}\n`
);

const total = dirSize(outDir);
const LIMIT = 1.5 * 1024 * 1024;
const mb = (total / (1024 * 1024)).toFixed(2);
console.log("router dist (login.html + assets):", mb, "MB");
if (total > LIMIT) {
  console.error(
    `SIZE GATE FAILED: ${mb} MB > 1.5 MB - strip the router variant to essential views`
  );
  process.exit(1);
}
