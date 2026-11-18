import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { v7 as uuidv7 } from "uuid";

/**
 * Hotspot platform tables on the sakti business Turso DB — plain server-side
 * tables, NOT device-synced (never add these to @sync-contract).
 * Columns per docs/plans/2026-11-13-hotspot-platform-design.md §3.
 */

export const hotspotTenants = sqliteTable("hotspot_tenants", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => uuidv7()),
  /** Reference to merchants.id (by convention — no hard FK so this package
   * stays decoupled from the device sync contract; see design §3). */
  merchantId: text("merchant_id").notNull(),
  /** Portal URL slug: hotspot.hieka.id/<slug> */
  slug: text("slug").notNull().unique(),
  /** Display name ("Warmindo Titik Temu") */
  name: text("name").notNull(),
  /** HMAC secret for voucher payloads (POS integration) */
  secret: text("secret").notNull(),
  /** Gateway IP on the router LAN (e.g. 192.168.1.1) — login URL target */
  routerHost: text("router_host").notNull(),
  /** Tunnel REST endpoint (e.g. http://sin18.tunnel.id:3252) */
  routerRestUrl: text("router_rest_url").notNull(),
  /** RouterOS REST credentials (Worker → router) */
  apiUser: text("api_user").notNull(),
  apiPassword: text("api_password").notNull(),
  /** Portal template variant (§5) */
  templateId: text("template_id").notNull(),
  /** Per-tenant overrides (colors, logo, ssid, …) */
  branding: text("branding", { mode: "json" }),
  /** Bearer capability untuk GET /script/:code — kode onboarding .rsc per tenant
   * (uuid v7 tanpa strip; null = belum di-generate oleh seed/onboarding). */
  scriptCode: text("script_code"),
  /** onboarding knobs (lanSubnet, dnsMode, rateLimit, extraDomains, …) —
   * defaults resolved in the .rsc generator; NULL = all defaults */
  config: text("config", { mode: "json" }),
  /** Provisioning state */
  status: text("status").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const hotspotVouchers = sqliteTable("hotspot_vouchers", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => uuidv7()),
  tenantId: text("tenant_id")
    .notNull()
    .references(() => hotspotTenants.id),
  /** Signed payload (canonical base64url) + HMAC hex */
  payload: text("payload").notNull(),
  sig: text("sig").notNull(),
  /** Voucher transaction id — one claim per tx */
  tx: text("tx").notNull().unique(),
  /** Duration, seconds */
  dur: integer("dur").notNull(),
  maxSplits: integer("max_splits").notNull(),
  /** Voucher exp, unix seconds */
  expiresAt: integer("expires_at").notNull(),
  nonce: text("nonce"),
  /** issued / claimed / revoked */
  status: text("status").notNull(),
  /** unix seconds, null until claimed */
  claimedAt: integer("claimed_at"),
  createdAt: text("created_at").notNull(),
});

/** Derived child hotspot accounts (audit trail of what the Worker pushed to
 * the router via REST). */
export const hotspotAccounts = sqliteTable("hotspot_accounts", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => uuidv7()),
  voucherId: text("voucher_id")
    .notNull()
    .references(() => hotspotVouchers.id),
  tenantId: text("tenant_id")
    .notNull()
    .references(() => hotspotTenants.id),
  username: text("username").notNull(),
  password: text("password").notNull(),
  deviceHint: text("device_hint"),
  createdAt: text("created_at").notNull(),
});
