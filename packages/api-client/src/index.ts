import type { ChildAccount, VoucherPayload } from "@repo/voucher-core";

/** Fetch-based client for the umkm-hotspot API. Runtime-agnostic (browsers, Workers, Node 18+). */
export interface HotspotClientOptions {
  /** API origin, e.g. "https://hotspot.hieka.id" (api lives at {origin}/api/v1) */
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

/**
 * Error codes mapped from POST /api/v1/split responses:
 * 400 malformed payload · 401 bad signature or expired · 409 already claimed /
 * in progress · 422 splitCount > max_s · 502 router unreachable.
 */
export type ClaimErrorCode = 400 | 401 | 409 | 422 | 502;

export interface SplitResult {
  accounts: ChildAccount[];
  ok: true;
  routerHost: string;
}

export interface SplitError {
  error: string;
  ok: false;
  status: ClaimErrorCode;
}

export interface TenantPublicConfig {
  colorAccent?: string;
  name: string;
  routerHost: string;
  tagline?: string;
}

const TRAILING_SLASH = /\/$/u;

export class HotspotClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: HotspotClientOptions) {
    this.baseUrl = options.baseUrl.replace(TRAILING_SLASH, "");
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  /** POST /api/v1/split — claim a voucher and split it across devices. */
  split(
    payload: Pick<VoucherPayload, "tid"> & {
      p: string;
      sig: string;
      splitCount: number;
    }
  ): Promise<SplitResult | SplitError> {
    return this.request("/api/v1/split", {
      body: JSON.stringify({
        p: payload.p,
        sig: payload.sig,
        splitCount: payload.splitCount,
      }),
      headers: { "content-type": "application/json" },
      method: "POST",
    });
  }

  /** GET /api/v1/tenant/{tid}/config — public branding + router login host. */
  async tenantConfig(tid: string): Promise<TenantPublicConfig> {
    const res = await this.fetchImpl(
      `${this.baseUrl}/api/v1/tenant/${encodeURIComponent(tid)}/config`
    );
    if (!res.ok) {
      throw new Error(`tenant config failed: ${res.status}`);
    }
    return res.json();
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, init);
    return res.json() as Promise<T>;
  }
}
