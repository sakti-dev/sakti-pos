import { describe, expect, it } from "vitest";

import { HotspotClient } from "../src/index";

describe(HotspotClient, () => {
  it("posts p, sig, splitCount to /api/v1/split", async () => {
    let capturedUrl = "";
    let capturedBody = "";
    const fetchImpl = ((url: string, init?: RequestInit) => {
      capturedUrl = url;
      capturedBody = String(init?.body);
      return Promise.resolve(
        Response.json({ accounts: [], ok: true, routerHost: "192.168.1.1" })
      );
    }) as typeof fetch;

    const client = new HotspotClient({
      baseUrl: "https://hotspot.hieka.id/",
      fetchImpl,
    });
    const result = await client.split({
      p: "abc",
      sig: "def",
      splitCount: 3,
      tid: "warmindo",
    });

    expect(capturedUrl).toBe("https://hotspot.hieka.id/api/v1/split");
    expect(JSON.parse(capturedBody)).toStrictEqual({
      p: "abc",
      sig: "def",
      splitCount: 3,
    });
    expect(result).toStrictEqual({
      accounts: [],
      ok: true,
      routerHost: "192.168.1.1",
    });
  });

  it("fetches tenant config with encoded tid", async () => {
    const fetchImpl = ((url: string) => {
      expect(url).toBe(
        "https://hotspot.hieka.id/api/v1/tenant/warmindo-titik-temu/config"
      );
      return Promise.resolve(
        Response.json({
          name: "Warmindo Titik Temu",
          routerHost: "192.168.1.1",
        })
      );
    }) as unknown as typeof fetch;

    const client = new HotspotClient({
      baseUrl: "https://hotspot.hieka.id",
      fetchImpl,
    });
    const config = await client.tenantConfig("warmindo-titik-temu");
    expect(config.routerHost).toBe("192.168.1.1");
  });
});
