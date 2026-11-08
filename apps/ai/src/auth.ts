/**
 * Tenancy + role context resolved by the authorize handshake (design D2).
 * This is the ONLY source of scoping for every tool call: merchant/outlet
 * identity is never accepted from the chat request body.
 */
export interface AuthContext {
  merchantId: string;
  /** Supervisor-locked working outlet; owners may be merchant-wide (null). */
  outletId: string | null;
  role: string;
  staffId: string | null;
  /**
   * Stable per-user identity (staff id, or the owner's user id for
   * register-only devices / cloud sessions). The client derives its ONE
   * thread id from this — owner and manager threads never mix.
   */
  principalId: string;
}

/** Roles allowed to chat (design D3 / spec: role gate, deny-by-default). */
const ALLOWED_ROLES = new Set(["owner", "supervisor"]);

export class AuthError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

/** Bearer-token scheme prefix, matched case-sensitively per RFC 7235. */
const BEARER_PREFIX = "Bearer ";

/**
 * Forwards the caller's bearer token to `POST /api/v1/ai/authorize` on the
 * API worker with the shared internal secret. The API worker is the only
 * credential authority; this service stores no tokens. No caching in v1 —
 * one Worker-to-Worker call per chat request (design D2).
 */
export async function authorize(
  request: Request,
  env: Env
): Promise<AuthContext> {
  const internalKey = env.INTERNAL_KEY;
  if (!internalKey) {
    // Misconfigured deployment: fail closed, no model calls.
    throw new AuthError(500, "AI service not configured");
  }

  const authHeader = request.headers.get("authorization");
  if (authHeader === null || !authHeader.startsWith(BEARER_PREFIX)) {
    throw new AuthError(401, "Missing bearer token");
  }
  const bearer = authHeader;

  const trimmedApiUrl = env.API_URL.endsWith("/")
    ? env.API_URL.slice(0, -1)
    : env.API_URL;
  const apiUrl = trimmedApiUrl;
  let response: Response;
  try {
    // Worker-to-worker via the service binding when bound (prod —
    // workers.dev subrequests to other workers.dev routes are blocked by
    // Cloudflare); plain fetch against API_URL otherwise (local/dev/test).
    const doFetch: typeof fetch = env.API ? env.API.fetch.bind(env.API) : fetch;
    response = await doFetch(`${apiUrl}/api/v1/ai/authorize`, {
      method: "POST",
      headers: {
        Authorization: bearer,
        "x-internal-key": internalKey,
        "Content-Type": "application/json",
      },
      body: "{}",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // Network failure / timeout reaching the API worker.
    throw new AuthError(502, "Authorization service unavailable");
  }

  if (response.status === 401 || response.status === 403) {
    throw new AuthError(401, "Unauthorized");
  }
  if (!response.ok) {
    throw new AuthError(502, "Authorization service error");
  }

  const payload = (await response.json()) as {
    merchantId?: unknown;
    outletId?: unknown;
    principalId?: unknown;
    role?: unknown;
    staffId?: unknown;
  };
  if (
    typeof payload.merchantId !== "string" ||
    typeof payload.role !== "string" ||
    typeof payload.principalId !== "string"
  ) {
    // principalId is REQUIRED: the client derives its per-user thread id
    // from it. Falling back to the merchant would silently share one
    // thread between owner and manager.
    throw new AuthError(502, "Authorization response malformed");
  }
  // Role gate lives here (the AI worker owns its policy); the authorize
  // endpoint reports roles faithfully, including kasir, for this check.
  if (!ALLOWED_ROLES.has(payload.role)) {
    throw new AuthError(403, "Forbidden");
  }

  return {
    merchantId: payload.merchantId,
    outletId: typeof payload.outletId === "string" ? payload.outletId : null,
    role: payload.role,
    staffId: typeof payload.staffId === "string" ? payload.staffId : null,
    principalId: payload.principalId,
  };
}
