import { Elysia } from "elysia";

/**
 * Permissive CORS for the public /api/v1 endpoints (design §8): the guest
 * portal is served from the MikroTik router (an arbitrary LAN host), so any
 * origin may call the API. The defense is the HMAC-signed voucher, not an
 * origin allowlist — echo the request Origin, or `*` when it is absent.
 *
 * Manual header injection keeps the worker lean (no @elysia/cors dep).
 */
const PUBLIC_API_PREFIX = "/api/v1";

const corsHeaders = (origin: string): Record<string, string> => ({
  "access-control-allow-headers": "content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-origin": origin,
  "access-control-max-age": "86400",
  vary: "Origin",
});

export const cors = new Elysia({ name: "cors" }).onRequest(
  ({ request, set }) => {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith(`${PUBLIC_API_PREFIX}/`)) {
      return;
    }
    const origin = request.headers.get("origin") ?? "*";
    for (const [name, value] of Object.entries(corsHeaders(origin))) {
      set.headers[name] = value;
    }
    if (request.method === "OPTIONS") {
      set.status = 204;
      return "";
    }
  }
);
