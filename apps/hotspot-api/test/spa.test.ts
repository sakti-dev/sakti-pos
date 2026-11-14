import { env, SELF } from "cloudflare:test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const INDEX_HTML = "<!doctype html><title>portal</title>";
const ASSET_JS = "console.log('asset');";

describe("SPA serving from R2 (integration via SELF)", () => {
  // seed the R2 binding the way Task 9's upload will (everything under spa/)
  beforeAll(async () => {
    await env.SPA.put("spa/index.html", INDEX_HTML, {
      httpMetadata: { contentType: "text/html" },
    });
    await env.SPA.put("spa/assets/index-abc123.js", ASSET_JS, {
      httpMetadata: { contentType: "text/javascript" },
    });
  });

  afterAll(async () => {
    await env.SPA.delete("spa/index.html");
    await env.SPA.delete("spa/assets/index-abc123.js");
  });

  it("serves index.html for a tenant claim path (no extension)", async () => {
    const response = await SELF.fetch(
      "https://example.com/warmindo-titik-temu/claim"
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    await expect(response.text()).resolves.toBe(INDEX_HTML);
  });

  it("serves index.html for the tenant root /{tid}/", async () => {
    const response = await SELF.fetch(
      "https://example.com/warmindo-titik-temu/"
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    await expect(response.text()).resolves.toBe(INDEX_HTML);
  });

  it("serves the exact asset for extensioned paths", async () => {
    const response = await SELF.fetch(
      "https://example.com/assets/index-abc123.js"
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("javascript");
    await expect(response.text()).resolves.toBe(ASSET_JS);
  });

  it("falls back to index.html for unknown extension-less paths (SPA routing)", async () => {
    const response = await SELF.fetch(
      "https://example.com/warmindo-titik-temu/bebas-apa-aja"
    );
    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe(INDEX_HTML);
  });

  it("404 for a missing extensioned asset (no SPA fallback)", async () => {
    const response = await SELF.fetch(
      "https://example.com/assets/tidak-ada-9999.js"
    );
    expect(response.status).toBe(404);
  });

  it("API routes still reach the Elysia app, not R2", async () => {
    const response = await SELF.fetch("https://example.com/api/v1/health");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toStrictEqual({ ok: true });
  });
});
