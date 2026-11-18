#!/usr/bin/env bun
/**
 * Seed (upsert) the pilot tenant row into hotspot_tenants on the sakti
 * business Turso DB (plan Task 6 — TENANTS_JSON removed from the worker).
 *
 * ALL sensitive values come from env / .dev.vars — no literals in this file.
 * Run:
 *   bun --env-file=.dev.vars apps/hotspot-api/scripts/seed-tenant.ts
 * Required env: TURSO_DATABASE_URL, HOTSPOT_VOUCHER_SECRET, HOTSPOT_API_PASSWORD
 * Optional env: TURSO_AUTH_TOKEN, REST_BASE_URL (default ""), HOTSPOT_MERCHANT_ID
 */
import { createClient } from "@libsql/client";
import { hotspotTenants } from "@repo/hotspot-db";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";

import { newScriptCode } from "../src/routes/script-code";

const PILOT_SLUG = "warmindo-titik-temu";
const PILOT_NAME = "Warmindo Titik Temu";
const PILOT_ROUTER_HOST = "192.168.1.1";
const PILOT_API_USER = "hotspot-api";

const requiredEnv = (key: string): string => {
  const value = process.env[key];
  if (!value) {
    console.error(
      `env ${key} kosong — isi .dev.vars / export dulu (nilai sensitif tidak boleh di-hardcode).`
    );
    process.exit(1);
  }
  return value;
};

const client = createClient({
  authToken: process.env.TURSO_AUTH_TOKEN,
  url: requiredEnv("TURSO_DATABASE_URL"),
});
const db = drizzle(client);

const now = new Date().toISOString();
const row = {
  apiPassword: requiredEnv("HOTSPOT_API_PASSWORD"),
  apiUser: PILOT_API_USER,
  merchantId: process.env.HOTSPOT_MERCHANT_ID ?? "pilot",
  name: PILOT_NAME,
  routerHost: PILOT_ROUTER_HOST,
  routerRestUrl: process.env.REST_BASE_URL ?? "",
  secret: requiredEnv("HOTSPOT_VOUCHER_SECRET"),
  scriptCode: newScriptCode(),
  slug: PILOT_SLUG,
  status: "active",
  templateId: "default",
};

await db
  .insert(hotspotTenants)
  .values({ ...row, createdAt: now, updatedAt: now })
  .onConflictDoUpdate({
    // bare column name — drizzle's default emits a table-qualified target,
    // which SQLite rejects against the hotspot_tenants_slug_unique index
    set: {
      ...row,
      updatedAt: now,
      // capability code NEVER rotates on re-seed — an already-issued
      // /script/<code> URL must keep working (SQL-side coalesce)
      scriptCode: sql`coalesce(${hotspotTenants.scriptCode}, excluded.script_code)`,
    },
    target: sql`slug`,
  });

console.log(`hotspot_tenants upserted (slug: ${PILOT_SLUG}).`);
