import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { app } from "../src/index";

// Permissive-origin policy is deliberate (design §8): the guest portal is
// served from an untrusted captive router, so any origin may call the public
// API — the defense is the HMAC-signed voucher, not an origin allowlist.
const BROWSER_ORIGIN = "https://portal.contoh.test";

const preflight = (path: string, method = "POST"): Request =>
  new Request(`https://example.com${path}`, {
    headers: {
      "access-control-request-headers": "content-type",
      "access-control-request-method": method,
      origin: BROWSER_ORIGIN,
    },
    method: "OPTIONS",
  });

describe("CORS on public /api/v1 endpoints", () => {
  it("preflight OPTIONS /api/v1/split → 204 with allow-origin echo", async () => {
    const response = await app.handle(preflight("/api/v1/split"));
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(
      BROWSER_ORIGIN
    );
  });

  it("preflight advertises methods + content-type header", async () => {
    const response = await app.handle(preflight("/api/v1/split"));
    expect(response.headers.get("access-control-allow-methods")).toContain(
      "POST"
    );
    expect(response.headers.get("access-control-allow-headers")).toContain(
      "content-type"
    );
  });

  it("preflight works on the tenant config endpoint too", async () => {
    const response = await app.handle(
      preflight("/api/v1/tenant/warmindo-titik-temu/config", "GET")
    );
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(
      BROWSER_ORIGIN
    );
  });

  it("actual responses carry access-control-allow-origin (permissive echo)", async () => {
    // invalid body → error response, handler never runs — header must be there
    // (status is environment-dependent: exact-mirror route compile differs
    // between the bun runtime and the workerd test pool)
    const response = await app.handle(
      new Request("https://example.com/api/v1/split", {
        body: "{}",
        headers: {
          "content-type": "application/json",
          origin: BROWSER_ORIGIN,
        },
        method: "POST",
      })
    );
    expect(response.status).not.toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(
      BROWSER_ORIGIN
    );
  });

  it("GET /api/v1/health carries the header with no Origin (falls back to *)", async () => {
    const response = await app.handle(
      new Request("https://example.com/api/v1/health")
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("non-API paths do NOT get CORS headers", async () => {
    const response = await app.handle(
      new Request("https://example.com/", {
        headers: { origin: BROWSER_ORIGIN },
      })
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("integration (SELF/AOT bundle): preflight still 204 after esbuild", async () => {
    const response = await SELF.fetch(preflight("/api/v1/split"));
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(
      BROWSER_ORIGIN
    );
  });
});
