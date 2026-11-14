import { hotspotTenants } from "@repo/hotspot-db";
import { eq } from "drizzle-orm";

import type { Db } from "../db/client";

/** Only these fields ever leave the API — tunnel creds stay server-side. */
export const publicTenantFields = ["name", "routerHost"] as const;

export type TenantPublicConfig = Pick<
  TenantRuntimeConfig,
  (typeof publicTenantFields)[number]
>;

export interface TenantRuntimeConfig {
  apiUser: string;
  /** Pilot hardcode (plan Task 6): hotspot_tenants has no max_splits column
   * yet — the split limit also travels inside the signed voucher payload. */
  maxSplits: number;
  name: string;
  /** tunnel URL forwarding to the router's www service (REST) */
  restBaseUrl: string;
  /** router login host, handed to the SPA for the Connect redirect */
  routerHost: string;
}

export const DEFAULT_MAX_SPLITS = 3;

export const toPublicConfig = (
  tenant: TenantRuntimeConfig
): TenantPublicConfig => ({ name: tenant.name, routerHost: tenant.routerHost });

/** hotspot_tenants row (by slug) → runtime config, or null when unknown. */
export const getTenantRuntimeConfig = async (
  db: Db,
  slug: string
): Promise<TenantRuntimeConfig | null> => {
  const rows = await db
    .select()
    .from(hotspotTenants)
    .where(eq(hotspotTenants.slug, slug))
    .limit(1);
  const row = rows[0];
  if (!row) {
    return null;
  }
  return {
    apiUser: row.apiUser,
    maxSplits: DEFAULT_MAX_SPLITS,
    name: row.name,
    restBaseUrl: row.routerRestUrl,
    routerHost: row.routerHost,
  };
};

export interface TenantConfigOutcome {
  body: TenantPublicConfig | Record<string, unknown>;
  status: number;
}

/** Route core for GET /api/v1/tenant/:tid/config — unknown slug → 404. */
export const tenantConfigOutcome = async (
  db: Db,
  tid: string
): Promise<TenantConfigOutcome> => {
  const tenant = await getTenantRuntimeConfig(db, tid);
  if (!tenant) {
    return { body: { error: "tenant tidak dikenal" }, status: 404 };
  }
  return { body: toPublicConfig(tenant), status: 200 };
};
