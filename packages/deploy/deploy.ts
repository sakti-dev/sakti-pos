/**
 * Full-auto deploy for the Sakti POS AI stack.
 *
 *   bun run deploy            (from the repo root; env from packages/deploy/.env)
 *
 * Steps: preflight → business DB migrations → FTS bootstrap → secrets →
 * deploy api worker → deploy ai worker (API_URL wired to the api URL) →
 * smoke check. Non-worker bindings come from packages/deploy/env.ts
 * (t3-oss/env-core validated).
 * DESTRUCTIVE-ADJACENT: applies DB migrations; secrets are overwritten.
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { env } from "./env";

const root = join(import.meta.dir, "..", "..");
const apiDir = join(root, "apps", "api");
const aiDir = join(root, "apps", "ai");

const log = (msg: string) => console.log(`[deploy] ${msg}`);
function die(msg: string): never {
  console.error(`[deploy] FAILED: ${msg}`);
  process.exit(1);
}

/** Run a command, inheriting stdout/stderr. Returns exit code. */
function run(cmd: string[], opts?: { cwd?: string; input?: string }): number {
  log(`$ ${cmd.join(" ")}`);
  const r = spawnSync(cmd[0], cmd.slice(1), {
    cwd: opts?.cwd ?? root,
    input: opts?.input,
    stdio: ["pipe", "inherit", "inherit"],
    env: process.env,
  });
  return r.status ?? 1;
}

/** Run a command, capturing stdout (returned) instead of inheriting it. */
function capture(
  cmd: string[],
  opts?: { cwd?: string }
): {
  code: number;
  stdout: string;
} {
  const r = spawnSync(cmd[0], cmd.slice(1), {
    cwd: opts?.cwd ?? root,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "inherit"],
    env: process.env,
  });
  return { code: r.status ?? 1, stdout: r.stdout ?? "" };
}

/** Set a Cloudflare Worker secret non-interactively. */
function putSecret(dir: string, name: string, value: string): void {
  const r = spawnSync("bunx", ["wrangler", "secret", "put", name], {
    cwd: dir,
    input: `${value}\n`,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "inherit"],
    env: process.env,
  });
  if (r.status !== 0) {
    die(`wrangler secret put ${name} failed`);
  }
  log(`secret ${name} set`);
}

// ── 1. Preflight ─────────────────────────────────────────────────────
log("preflight: wrangler auth");
const who = capture(["bunx", "wrangler", "whoami"], { cwd: apiDir });
if (who.code !== 0 || !/logged in|You are logged in|@/.test(who.stdout)) {
  die("wrangler is not logged in — run `bunx wrangler login` first");
}

// ── 2. Business DB migrations (non-destructive, tracked) ────────────
log("business DB migrations");
if (run(["bun", "apps/api/scripts/db-migrate.ts"]) !== 0) {
  die("business DB migration failed");
}

// ── 3. FTS bootstrap on the business DB ─────────────────────────────
log("FTS bootstrap (FTS_MODE=turso)");
process.env.BUSINESS_TURSO_DATABASE_URL = env.BUSINESS_TURSO_DATABASE_URL;
process.env.BUSINESS_TURSO_AUTH_TOKEN = env.BUSINESS_TURSO_AUTH_TOKEN;
process.env.FTS_MODE = "turso";
if (run(["bun", "apps/ai/scripts/ensure-fts.ts"], { cwd: aiDir }) !== 0) {
  die("FTS bootstrap failed");
}

// ── 4. API worker secrets ───────────────────────────────────────────
log("api worker secrets");
const apiSecrets: [string, string][] = [
  ["BUSINESS_TURSO_DATABASE_URL", env.BUSINESS_TURSO_DATABASE_URL],
  ["BUSINESS_TURSO_AUTH_TOKEN", env.BUSINESS_TURSO_AUTH_TOKEN],
  ["GOOGLE_CLIENT_ID", env.GOOGLE_CLIENT_ID],
  ["INTERNAL_KEY", env.INTERNAL_KEY],
  ["ASSET_S3_BUCKET", env.ASSET_S3_BUCKET],
  ["ASSET_S3_ENDPOINT", env.ASSET_S3_ENDPOINT],
  ["ASSET_S3_ACCESS_KEY_ID", env.ASSET_S3_ACCESS_KEY_ID],
  ["ASSET_S3_SECRET_ACCESS_KEY", env.ASSET_S3_SECRET_ACCESS_KEY],
];
for (const [name, value] of apiSecrets) {
  putSecret(apiDir, name, value);
}

// ── 5. Deploy api worker ────────────────────────────────────────────
log("deploying api worker");
const apiDeploy = spawnSync("bunx", ["wrangler", "deploy"], {
  cwd: apiDir,
  encoding: "utf8",
  stdio: ["pipe", "pipe", "inherit"],
  env: process.env,
});
if (apiDeploy.status !== 0) {
  die("api worker deploy failed");
}
const apiUrl = (apiDeploy.stdout ?? "").match(
  /https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/
)?.[0];
if (!apiUrl) {
  die("could not parse the deployed api URL from wrangler output");
}
log(`api worker live at ${apiUrl}`);

// ── 6. AI worker secrets (API_URL points at the deployed api) ───────
log("ai worker secrets");
const aiSecrets: [string, string][] = [
  ["ZHIPU_API_KEY", env.ZHIPU_API_KEY],
  ["SUBQ_API_KEY", env.SUBQ_API_KEY],
  ["INTERNAL_KEY", env.INTERNAL_KEY],
  ["API_URL", apiUrl],
  ["AI_TURSO_DATABASE_URL", env.AI_TURSO_DATABASE_URL],
  ["AI_TURSO_AUTH_TOKEN", env.AI_TURSO_AUTH_TOKEN],
  ["BUSINESS_TURSO_DATABASE_URL", env.BUSINESS_TURSO_DATABASE_URL],
  ["BUSINESS_TURSO_AUTH_TOKEN", env.BUSINESS_TURSO_AUTH_TOKEN],
];
for (const [name, value] of aiSecrets) {
  putSecret(aiDir, name, value);
}

// ── 7. Deploy ai worker ─────────────────────────────────────────────
log("deploying ai worker");
const aiDeploy = spawnSync(
  "bunx",
  ["wrangler", "deploy", "--var", `API_URL:${apiUrl}`],
  {
    cwd: aiDir,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "inherit"],
    env: process.env,
  }
);
if (aiDeploy.status !== 0) {
  die("ai worker deploy failed");
}
const aiUrl = (aiDeploy.stdout ?? "").match(
  /https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/
)?.[0];
if (!aiUrl) {
  die("could not parse the deployed ai URL from wrangler output");
}
log(`ai worker live at ${aiUrl}`);

// ── 8. Smoke check (reachable + auth gates wired) ───────────────────
log("smoke check");
const apiSmoke = await fetch(`${apiUrl}/api/ai/authorize`, { method: "POST" });
const aiSmoke = await fetch(`${aiUrl}/v1/me`);
log(`api /api/ai/authorize (no auth) -> ${apiSmoke.status} (expect 401)`);
log(`ai /v1/me (no auth) -> ${aiSmoke.status} (expect 401)`);
if (apiSmoke.status !== 401 || aiSmoke.status !== 401) {
  die("smoke check failed — unexpected status from the auth gates");
}

// ── Done ─────────────────────────────────────────────────────────────
console.log(`\n[deploy] ✅ done.
  api: ${apiUrl}
  ai:  ${aiUrl}

Device (APK) build — set before building:
  VITE_AI_URL=${aiUrl}/v1/chat
`);
