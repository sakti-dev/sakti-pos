import { env, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("task 1 — bindings & vars (test environment)", () => {
  it("exposes the SPA R2 binding", () => {
    expect(env.SPA).toBeDefined();
    expect(env.SPA.put).toBeTypeOf("function");
  });

  it("exposes the test VOUCHER_SECRET and TURSO_DATABASE_URL", () => {
    // .dev.vars overrides env.test values locally (wrangler semantics:
    // dev.vars wins), so assert the wiring, not exact fixture content.
    expect(env.VOUCHER_SECRET).toBeTruthy();
    expect(env.TURSO_DATABASE_URL).toBeTypeOf("string");
  });

  it("still serves /api/v1/health with bindings loaded (integration, via SELF)", async () => {
    const response = await SELF.fetch("https://example.com/api/v1/health");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toStrictEqual({ ok: true });
  });
});
