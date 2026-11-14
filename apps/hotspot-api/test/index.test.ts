import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { app } from "../src/index";

describe("umkm-hotspot api", () => {
  it("responds on / (unit style, via app.handle)", async () => {
    const response = await app.handle(new Request("https://example.com/"));
    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe("umkm-hotspot api");
  });

  it("responds on /api/v1/health (unit style, via app.handle)", async () => {
    const response = await app.handle(
      new Request("https://example.com/api/v1/health")
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toStrictEqual({ ok: true });
  });

  // SELF = the built bundle from dist/worker.js (AOT-compiled); the test script
  // runs `esbuild build.ts` first.
  it("responds on /api/v1/health (integration style, via SELF)", async () => {
    const response = await SELF.fetch("https://example.com/api/v1/health");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toStrictEqual({ ok: true });
  });
});
