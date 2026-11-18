import type { ChildAccount } from "@repo/voucher-core";

/**
 * API origin. Same-origin (CF-hosted Worker) when unset; the router-hosted
 * build bakes the worker URL via .env.router (VITE_API_BASE) and calls it
 * cross-origin (CORS is permissive by design §8 — defense is HMAC).
 * Read lazily so vi.stubEnv can vary it in tests.
 */
const apiBase = (): string => (import.meta.env.VITE_API_BASE ?? "") as string;

/** Same-origin API: the Worker serves both this SPA and /api/v1/*. */
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type SplitErrorCode = 400 | 401 | 409 | 422 | 502;

export interface SplitSuccess {
  accounts: ChildAccount[];
  /** true when this voucher was claimed before — accounts are re-derived, reusable as-is */
  alreadyClaimed: boolean;
  /** client-perceived duration of the whole request */
  clientMs: number;
  ok: true;
  routerHost: string;
}

export interface SplitFailure {
  /** client-perceived duration of the whole request */
  clientMs: number;
  error: string;
  ok: false;
  status: SplitErrorCode | 500;
}

export type SplitResult = SplitSuccess | SplitFailure;

export const postSplit = async (
  fetchImpl: FetchLike,
  body: { p: string; sig: string; splitCount: number }
): Promise<SplitResult> => {
  const started = performance.now();
  let response: Response;
  try {
    response = await fetchImpl(`${apiBase()}/api/v1/split`, {
      body: JSON.stringify({
        p: body.p,
        sig: body.sig,
        splitCount: body.splitCount,
      }),
      headers: { "content-type": "application/json" },
      method: "POST",
    });
  } catch {
    return {
      clientMs: Math.round(performance.now() - started),
      error: "router tidak bisa dihubungi",
      ok: false,
      status: 502,
    };
  }
  const data = (await response.json()) as {
    success: boolean;
    already_claimed?: boolean;
    error?: string;
    accounts?: ChildAccount[];
    routerHost?: string;
  };
  const clientMs = Math.round(performance.now() - started);
  if (!(data.success && data.accounts && data.routerHost)) {
    return {
      clientMs,
      error: data.error ?? "terjadi kesalahan",
      ok: false,
      status: response.status as SplitFailure["status"],
    };
  }
  return {
    accounts: data.accounts,
    alreadyClaimed: data.already_claimed === true,
    clientMs,
    ok: true,
    routerHost: data.routerHost,
  };
};

export interface TenantConfig {
  name: string;
  routerHost: string;
}

export const getTenantConfig = async (
  fetchImpl: FetchLike,
  tid: string
): Promise<TenantConfig> => {
  const response = await fetchImpl(
    `${apiBase()}/api/v1/tenant/${encodeURIComponent(tid)}/config`
  );
  if (!response.ok) {
    throw new Error(`tenant config failed: ${response.status}`);
  }
  return (await response.json()) as TenantConfig;
};
