#!/usr/bin/env bun
/**
 * Generate a signed voucher QR for a tenant, reading VOUCHER_SECRET from
 * apps/api/.dev.vars. Every run produces a unique `tx`, so re-running never
 * collides with a previously claimed voucher.
 *
 * Usage: bun run hotspot:voucher    (from repo root)
 *        bun apps/api/scripts/gen-voucher.ts [--dur 180] [--max-s 3] [--host 192.168.1.1] [--out <file>]
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { encodeVoucher } from "@repo/voucher-core";
import QRCode from "qrcode";

const args = process.argv.slice(2);
const flag = (name: string, fallback: string): string => {
  const index = args.indexOf(`--${name}`);
  return index !== -1 && args[index + 1] !== undefined
    ? args[index + 1]
    : fallback;
};

const devVarsPath = path.resolve(import.meta.dir, "../.dev.vars");
const secret = readFileSync(devVarsPath, "utf-8")
  .split("\n")
  .find((line) => line.startsWith("VOUCHER_SECRET="))
  ?.slice("VOUCHER_SECRET=".length)
  .trim();

if (!secret) {
  console.error(`VOUCHER_SECRET not found in ${devVarsPath}`);
  process.exit(1);
}

const tid = "warmindo-titik-temu";
const durMinutes = Number(flag("dur", "180"));
const maxSplits = Number(flag("max-s", "3"));
const nonce = Math.random().toString(36).slice(2, 8);
const tx = `TX-${Date.now().toString(36).toUpperCase()}-${nonce.toUpperCase()}`;
const payload = {
  dur: durMinutes,
  exp: Math.floor(Date.now() / 1000) + 6 * 3600,
  max_s: maxSplits,
  nonce,
  tid,
  tx,
};

const { p, sig } = await encodeVoucher(payload, secret);
// §8: the QR points at the ROUTER, not the CF SPA — captive intercept
// serves login.html, which captures p/sig from $(link-orig) (the original
// URL the guest requested) and hands them into the claim flow.
const routerHost = flag("host", "192.168.1.1");
const url = `http://${routerHost}/login?p=${p}&sig=${sig}`;

const outPath = flag("out", `voucher-${tx}.png`);
await QRCode.toFile(outPath, url, { margin: 2, width: 512 });
writeFileSync(outPath.replace(/\.png$/u, ".url.txt"), url);

const expires = new Date(payload.exp * 1000).toLocaleString("id-ID", {
  timeZone: "Asia/Jakarta",
});
console.log(`tx       : ${payload.tx}`);
console.log(`durasi   : ${payload.dur} menit per device`);
console.log(`max split: ${payload.max_s} device`);
console.log(`expired  : ${expires} WIB`);
console.log(`QR       : ${path.resolve(outPath)}`);
console.log(`URL      : ${outPath.replace(/\.png$/u, ".url.txt")}`);
