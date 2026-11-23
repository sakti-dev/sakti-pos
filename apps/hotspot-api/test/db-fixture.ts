import { drizzle } from "drizzle-orm/libsql";

import type { Db } from "../src/db/client";

/**
 * hotspot_tenants columns in schema-definition order — the fixture returns
 * positional rows (drizzle's libsql session maps results by index, exactly
 * like the real client does).
 */
const TENANT_COLUMNS = [
  "id",
  "merchant_id",
  "slug",
  "name",
  "secret",
  "router_host",
  "router_rest_url",
  "api_user",
  "api_password",
  "template_id",
  "branding",
  "script_code",
  "status",
  "created_at",
  "updated_at",
] as const;

export interface SeedTenant {
  apiUser: string;
  /** per-tenant branding overrides (accent) — served via /portal-data */
  branding?: { accent?: string };
  /** tenant config (knobs + kredensial VPN SSTP) — dibaca saat render .rsc */
  config?: Record<string, unknown> | null;
  name: string;
  routerHost: string;
  routerRestUrl: string;
  /** bearer capability untuk GET /script/:code (null = belum di-generate) */
  scriptCode?: string;
  secret?: string;
  slug: string;
  /** portal template selector (default "studio") */
  templateId?: string;
}

export const WARMINDO_SEED: SeedTenant = {
  apiUser: "hotspot-api",
  config: {
    tunnelPassword: "tunnel-pass-test",
    tunnelServer: "sstp.provider.example",
    tunnelUser: "warmindotitiktemu",
  },
  name: "Warmindo Titik Temu",
  routerHost: "192.168.1.1",
  routerRestUrl: "http://tunnel.test:3252",
  slug: "warmindo-titik-temu",
};

/**
 * In-process DB fixture: a real drizzle client over a fake @libsql/client that
 * evaluates what the tenant lookup issues — `select … from hotspot_tenants
 * where slug = ?` — from the positional SQL args. The vitest pool runs the
 * worker inside workerd, where the web build of @libsql/client rejects
 * `:memory:`/`file:` URLs, so the fixture fakes the transport (SQL + args in,
 * positional rows out) instead of the drizzle chain itself.
 */
export const createTenantDb = (tenants: SeedTenant[]): Db => {
  const client = createFakeTenantClient(tenants);
  return drizzle(client as never) as unknown as Db;
};

/** The raw fake transport, exposed so tests can pin its guard behavior. */
export const createFakeTenantClient = (tenants: SeedTenant[]) => ({
  execute: (stmt: { args: unknown[]; sql: string }) => {
    if (!stmt.sql.includes("hotspot_tenants")) {
      return Promise.reject(
        new Error(`fixture db: unexpected statement: ${stmt.sql}`)
      );
    }
    // two lookup shapes the routes issue: by slug (config/claim) and by
    // script_code (GET /script/:code bearer capability)
    const byScriptCode = stmt.sql.includes('script_code" =');
    const wanted = stmt.args[0];
    const matched = tenants.filter((t) =>
      byScriptCode ? t.scriptCode === wanted : t.slug === wanted
    );
    const result = {
      columns: [...TENANT_COLUMNS],
      lastInsertRowid: undefined,
      rows: matched.map((t) => [
        "", // id
        "pilot", // merchant_id
        t.slug,
        t.name,
        t.secret ?? "", // secret
        t.routerHost,
        t.routerRestUrl,
        t.apiUser,
        "", // api_password
        t.templateId ?? "studio", // template_id
        t.branding == null ? null : JSON.stringify(t.branding), // branding
        // (kolom json drizzle mem-parse string — libsql asli mengembalikan teks)
        t.scriptCode ?? null, // script_code (bearer capability)
        t.config == null ? null : JSON.stringify(t.config), // config
        "active", // status
        "", // created_at
        "", // updated_at
      ]),
      rowsAffected: 0,
    };
    return Promise.resolve(result);
  },
});
