import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

/**
 * Validated deploy environment — the SINGLE source of truth for every
 * variable the deployment touches. Mirrors the audited runtime usage of
 * both workers (apps/api + apps/ai); unused legacy keys were removed.
 * Loaded from packages/deploy/.env via bun --env-file.
 */
export const env = createEnv({
  server: {
    // ── Business DB (both workers: api runtime + ai tools/FTS) ──
    BUSINESS_TURSO_DATABASE_URL: z.url(),
    BUSINESS_TURSO_AUTH_TOKEN: z.string().min(10),

    // ── API worker ──
    GOOGLE_CLIENT_ID: z.string().min(5),
    ASSET_S3_BUCKET: z.string().min(1),
    ASSET_S3_ENDPOINT: z.url(),
    ASSET_S3_REGION: z.string().default("auto"),
    ASSET_S3_ACCESS_KEY_ID: z.string().min(5),
    ASSET_S3_SECRET_ACCESS_KEY: z.string().min(5),
    // Ops-only (scripts/sync-cleanup.ts); not a worker binding.
    SYNC_EVENT_RETENTION_DAYS: z.coerce.number().int().positive().optional(),

    // ── Shared ──
    INTERNAL_KEY: z.string().min(20),

    // ── AI worker ──
    ZHIPU_API_KEY: z.string().min(10),
    SUBQ_API_KEY: z.string().min(10),
    AI_TURSO_DATABASE_URL: z.url(),
    AI_TURSO_AUTH_TOKEN: z.string().min(10),
    FTS_MODE: z.enum(["turso", "fts5"]).default("turso"),

    // ── Hotspot worker (umkm-hotspot-api @ hotspot.hieka.id) ──
    // DB = the business Turso above (BUSINESS_TURSO_* reused). Key names
    // mirror apps/hotspot-api/.dev.vars (seed-tenant.ts / gen-voucher.ts).
    HOTSPOT_VOUCHER_SECRET: z.string().min(10),
  HOTSPOT_INTERNAL_KEY: z.string().min(20),
    HOTSPOT_TUNNEL_API_PASS: z.string().min(5),
    // Tunnel.id forwarding URL for the router REST API — not secret.
    // Optional: seed defaults restBaseUrl to "" when absent.
    HOTSPOT_REST_BASE_URL: z.url().optional(),
  },
  runtimeEnv: process.env,
});
