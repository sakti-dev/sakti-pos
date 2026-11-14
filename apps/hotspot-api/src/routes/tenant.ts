import type { TenantRuntimeConfig } from "./split";

/** Only these fields ever leave the API — tunnel creds stay server-side. */
export const publicTenantFields = ["name", "routerHost"] as const;

export type TenantPublicConfig = Pick<
  TenantRuntimeConfig,
  (typeof publicTenantFields)[number]
>;

export const getTenantPublicConfig = (
  tenants: Record<string, TenantRuntimeConfig>,
  tid: string
): TenantPublicConfig | null => {
  const tenant = tenants[tid];
  if (!tenant) {
    return null;
  }
  return { name: tenant.name, routerHost: tenant.routerHost };
};

/** Parse + validate the tenant registry — fail fast on legacy/incomplete shape
 * (a missing restBaseUrl once produced an opaque 500 AFTER a claim succeeded). */
export const parseTenantsJson = (json: string) => {
  const tenants = JSON.parse(json) as Record<string, TenantRuntimeConfig>;
  for (const [tid, tenant] of Object.entries(tenants)) {
    const missing = (
      ["name", "routerHost", "restBaseUrl", "apiUser", "maxSplits"] as const
    ).filter((key) => tenant[key] === undefined);
    if (missing.length > 0) {
      throw new Error(
        `TENANTS_JSON: tenant "${tid}" is missing fields: ${missing.join(", ")}`
      );
    }
  }
  return tenants;
};
