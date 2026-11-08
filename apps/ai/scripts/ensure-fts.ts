import { readFileSync } from "node:fs";
import { createClient } from "@libsql/client";
import { ensureFts, type FtsMode } from "../src/tools/fts-schema";

/**
 * One-time/idempotent FTS bootstrap for the recipes tool. Run automatically
 * by `scripts/dev` (local); on Turso Cloud deploy, run once with
 * FTS_MODE=turso + the cloud BUSINESS_TURSO_* credentials (or via console).
 * Never throws — failure degrades the tool to LIKE matching.
 */

const loadDevVars = (): Record<string, string> => {
  const vars: Record<string, string> = {};
  try {
    for (const line of readFileSync(".dev.vars", "utf8").split("\n")) {
      const m = line.match(/^([A-Z_]+)\s*=\s*(.*)$/);
      if (m) vars[m[1]] = m[2].replace(/^"|"$|^'|'$/g, "");
    }
  } catch {
    // No .dev.vars — rely on process env only.
  }
  return vars;
};

const devVars = loadDevVars();
const get = (key: string): string | undefined => process.env[key] ?? devVars[key];

const url = get("BUSINESS_TURSO_DATABASE_URL");
const mode: FtsMode = get("FTS_MODE") === "turso" ? "turso" : "fts5";
if (!url) {
  console.log("[ensure-fts] BUSINESS_TURSO_DATABASE_URL not set — skipping (tool falls back to LIKE).");
  process.exit(0);
}

const client = createClient({ url, authToken: get("BUSINESS_TURSO_AUTH_TOKEN") });
const ok = await ensureFts(client, mode);
console.log(`[ensure-fts] mode=${mode} ${ok ? "ready" : "unavailable — tool will degrade to LIKE"}`);
process.exit(0);
