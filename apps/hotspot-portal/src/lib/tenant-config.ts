export interface TenantConfig {
  name: string;
  slug: string;
}

/**
 * Router-hosted build: config.json sits next to login.html on the router
 * (worker-generated per tenant via /portal-data/:code/config.json). The
 * CF-hosted variant has no such file — the fetch fails and we return null
 * (the caller falls back to the voucher payload's tid).
 */
export const fetchTenantConfig = async (): Promise<TenantConfig | null> => {
  try {
    const response = await fetch("./config.json", { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    const parsed = (await response.json()) as Partial<TenantConfig>;
    return typeof parsed.name === "string" && typeof parsed.slug === "string"
      ? { name: parsed.name, slug: parsed.slug }
      : null;
  } catch {
    return null;
  }
};
