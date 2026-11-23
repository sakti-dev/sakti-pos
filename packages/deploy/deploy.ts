/**
 * Full-auto deploy for the Sakti POS AI stack.
 *
 *   bun run deploy            (from the repo root; env from packages/deploy/.env)
 *
 * Steps: preflight → business DB migrations → hotspot worker (seed +
 * secrets + deploy + smoke) → FTS bootstrap → secrets →
 * deploy api worker → deploy ai worker (API_URL wired to the api URL) →
 * smoke check. Non-worker bindings come from packages/deploy/env.ts
 * (t3-oss/env-core validated).
 * DESTRUCTIVE-ADJACENT: applies DB migrations; secrets are overwritten.
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { env } from "./env";

const buildApk = process.argv.includes("--apk");

const root = join(import.meta.dir, "..", "..");
const apiDir = join(root, "apps", "api");
const aiDir = join(root, "apps", "ai");
const hotspotDir = join(root, "apps", "hotspot-api");
const hotspotUrl = "https://hotspot.hieka.id";

const log = (msg: string) => console.log(`[deploy] ${msg}`);

/**
 * `turso db show <name> --url` prints turso:// URLs (CLI-only scheme);
 * the libsql client needs libsql://. Accept either, always normalize.
 */
const TURSO_SCHEME_PATTERN = /^turso:\/\//;

const libsqlUrl = (u: string): string =>
  u.replace(TURSO_SCHEME_PATTERN, "libsql://");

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
process.env.BUSINESS_TURSO_DATABASE_URL = libsqlUrl(
  env.BUSINESS_TURSO_DATABASE_URL
);
if (run(["bun", "apps/api/scripts/db-migrate.ts"]) !== 0) {
  die("business DB migration failed");
}

// ── 2b. Hotspot worker (umkm-hotspot-api @ hotspot.hieka.id) ────────
// Same business Turso (migration above created hotspot_* + claims).
// Seed first (idempotent upsert), then secrets, deploy, smoke.

// Tenant seed — key names mirror apps/hotspot-api/.dev.vars
// (scripts/seed-tenant.ts). api_password = the Tunnel/router REST pass.
log("hotspot tenant seed (hotspot_tenants)");
process.env.TURSO_DATABASE_URL = libsqlUrl(env.BUSINESS_TURSO_DATABASE_URL);
process.env.TURSO_AUTH_TOKEN = env.BUSINESS_TURSO_AUTH_TOKEN;
process.env.HOTSPOT_VOUCHER_SECRET = env.HOTSPOT_VOUCHER_SECRET;
process.env.HOTSPOT_API_PASSWORD = env.HOTSPOT_TUNNEL_API_PASS;
if (env.HOTSPOT_REST_BASE_URL) {
  process.env.REST_BASE_URL = env.HOTSPOT_REST_BASE_URL;
}
if (
  run(["bun", join(hotspotDir, "scripts", "seed-tenant.ts")], {
    cwd: hotspotDir,
  }) !== 0
) {
  die("hotspot tenant seed failed");
}

// Secrets (idempotent — overwritten on every deploy). TURSO_DATABASE_URL
// itself stays a var, passed on deploy below — the wrangler.jsonc var is
// a stale legacy hostname and must not win.
log("hotspot worker secrets");
const hotspotSecrets: [string, string][] = [
  ["VOUCHER_SECRET", env.HOTSPOT_VOUCHER_SECRET],
  ["TURSO_AUTH_TOKEN", env.BUSINESS_TURSO_AUTH_TOKEN],
  ["TUNNEL_API_PASS", env.HOTSPOT_TUNNEL_API_PASS],
  ["HOTSPOT_INTERNAL_KEY", env.HOTSPOT_INTERNAL_KEY],
];
for (const [name, value] of hotspotSecrets) {
  putSecret(hotspotDir, name, value);
}

log("deploying hotspot worker");
const hotspotDeploy = spawnSync(
  "bunx",
  [
    "wrangler",
    "deploy",
    "--env",
    "",
    "--var",
    `TURSO_DATABASE_URL:${libsqlUrl(env.BUSINESS_TURSO_DATABASE_URL)}`,
    // admin platform UI: auth proxy + bearer delegation target (the API
    // worker's own canonical domain, same constant as step 5's log) + GIS
    "--var",
    "API_URL:https://umkm-smart.hieka.id",
    "--var",
    `GOOGLE_CLIENT_ID:${env.GOOGLE_CLIENT_ID}`,
  ],
  {
    cwd: hotspotDir,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "inherit"],
    env: process.env,
  }
);
if (hotspotDeploy.status !== 0) {
  die("hotspot worker deploy failed");
}
log(`hotspot worker live at ${hotspotUrl}`);

log("hotspot smoke check");
const hotspotSmoke = await fetch(
  `${hotspotUrl}/api/v1/tenant/warmindo-titik-temu/config`
);
log(
  `hotspot /api/v1/tenant/warmindo-titik-temu/config -> ${hotspotSmoke.status} (expect 200)`
);
if (hotspotSmoke.status !== 200) {
  die("hotspot smoke check failed — tenant config endpoint not healthy");
}

// ── 3. FTS bootstrap on the business DB ─────────────────────────────
log("FTS bootstrap (FTS_MODE=turso)");
process.env.BUSINESS_TURSO_DATABASE_URL = libsqlUrl(
  env.BUSINESS_TURSO_DATABASE_URL
);
process.env.BUSINESS_TURSO_AUTH_TOKEN = env.BUSINESS_TURSO_AUTH_TOKEN;
process.env.FTS_MODE = "turso";
if (
  run(["bun", join(aiDir, "scripts", "ensure-fts.ts")], { cwd: aiDir }) !== 0
) {
  die("FTS bootstrap failed");
}

// ── 3b. AI DB schema (Mastra chat/OM tables — lazy otherwise) ───────
log("AI DB schema (Mastra)");
process.env.AI_TURSO_DATABASE_URL = libsqlUrl(env.AI_TURSO_DATABASE_URL);
process.env.AI_TURSO_AUTH_TOKEN = env.AI_TURSO_AUTH_TOKEN;
if (
  run(["bun", join(aiDir, "scripts", "init-ai-db.ts")], { cwd: aiDir }) !== 0
) {
  die("AI DB schema init failed");
}

// ── 3b. Web site (SolidStart on workers, route umkm-smart.hieka.id/*) ─
log("building web site (nitro preset cloudflare_module)");
process.env.NITRO_PRESET = "cloudflare_module";
if (run(["pnpm", "build"], { cwd: join(root, "apps", "web") }) !== 0) {
  die("web site build failed");
}
log("deploying web worker");
if (
  run(["bunx", "wrangler", "deploy"], { cwd: join(root, "apps", "web") }) !== 0
) {
  die("web worker deploy failed");
}
log("web worker live at https://umkm-smart.hieka.id");

// ── 4. API worker secrets ───────────────────────────────────────────
log("api worker secrets");
const apiSecrets: [string, string][] = [
  ["BUSINESS_TURSO_DATABASE_URL", libsqlUrl(env.BUSINESS_TURSO_DATABASE_URL)],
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
// Custom routes are declared in wrangler.jsonc — wrangler disables the
// workers.dev trigger when routes exist, so the canonical base is the
// domain (api serves /api/*). Keep any parsed URL for the log line.
const apiUrl =
  (apiDeploy.stdout ?? "").match(
    /https:\/\/[a-z0-9.-]+\.(?:workers\.dev|hieka\.id)/
  )?.[0] ?? "https://umkm-smart.hieka.id";
log(`api worker live at ${apiUrl}`);

// ── 6. AI worker secrets (worker-to-worker calls go through the API
// service binding; API_URL stays a local-only jsonc var)
log("ai worker secrets");
const aiSecrets: [string, string][] = [
  ["ZHIPU_API_KEY", env.ZHIPU_API_KEY],
  ["SUBQ_API_KEY", env.SUBQ_API_KEY],
  ["INTERNAL_KEY", env.INTERNAL_KEY],
  ["AI_TURSO_DATABASE_URL", libsqlUrl(env.AI_TURSO_DATABASE_URL)],
  ["AI_TURSO_AUTH_TOKEN", env.AI_TURSO_AUTH_TOKEN],
  ["BUSINESS_TURSO_DATABASE_URL", libsqlUrl(env.BUSINESS_TURSO_DATABASE_URL)],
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
// ai serves its app under the /ai mount on the domain route.
const aiUrl =
  (aiDeploy.stdout ?? "").match(
    /https:\/\/[a-z0-9.-]+\.(?:workers\.dev|hieka\.id)/
  )?.[0] ?? "https://umkm-smart.hieka.id/ai";
log(`ai worker live at ${aiUrl}`);

// ── 8. Smoke check (reachable + auth gates wired) ───────────────────
log("smoke check");
// Wrong internal key -> the api gate answers 401 before any DB work.
const apiSmoke = await fetch(`${apiUrl}/api/v1/ai/authorize`, {
  method: "POST",
  headers: {
    "x-internal-key": "wrong",
    authorization: "Bearer probe",
    "content-type": "application/json",
  },
  body: "{}",
});
// Bogus bearer through the ai gate -> 401 propagated from the api
// (via the service binding) — also proves the api<->ai wiring works.
const aiSmoke = await fetch(`${aiUrl}/v1/me`, {
  headers: { authorization: "Bearer probe" },
});
log(`api /api/v1/ai/authorize (wrong key) -> ${apiSmoke.status} (expect 401)`);
log(`ai /v1/me (bogus bearer) -> ${aiSmoke.status} (expect 401)`);
if (apiSmoke.status !== 401 || aiSmoke.status !== 401) {
  die("smoke check failed — unexpected status from the auth gates");
}

// ── Done ─────────────────────────────────────────────────────────────
console.log(`\n[deploy] ✅ done.
  site:    https://umkm-smart.hieka.id
  api:     ${apiUrl}
  ai:      ${aiUrl}/v1/chat
  hotspot: ${hotspotUrl}`);

if (buildApk) {
  log("building release APK against the deployed workers...");
  const apk = spawnSync("bash", ["scripts/build-apk"], {
    cwd: join(root, "apps", "pos-app"),
    stdio: "inherit",
    env: {
      ...process.env,
      API_URL: apiUrl,
      VITE_API_URL: apiUrl,
      // sse.ts treats VITE_AI_URL as a BASE URL (it appends /v1/chat itself)
      VITE_AI_URL: aiUrl,
    },
  });
  if (apk.status !== 0) {
    die("APK build failed");
  }
  log("APK ready (sakti-pos-prod-*.apk)");
} else {
  console.log(`\nDevice (APK) build — pass --apk or set before building:
  VITE_API_URL=${apiUrl}
  VITE_AI_URL=${aiUrl}
`);
}
