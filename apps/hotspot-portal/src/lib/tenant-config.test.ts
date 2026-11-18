import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchTenantConfig } from "./tenant-config";

const okJson = (body: unknown): Response =>
  ({
    json: async () => body,
    ok: true,
  }) as Response;

const notFound = (): Response => ({ ok: false }) as Response;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchTenantConfig (branding.json di sebelah login.html)", () => {
  it("mengembalikan config dari worker (name + slug)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(okJson({ name: "Warmindo Titik Temu", slug: "warmindo-titik-temu" }))
    );

    const config = await fetchTenantConfig();
    expect(config).toEqual({
      name: "Warmindo Titik Temu",
      slug: "warmindo-titik-temu",
    });
    expect(vi.mocked(fetch)).toHaveBeenCalledWith("./config.json", {
      cache: "no-store",
    });
  });

  it("null saat fetch gagal (mode CF, atau file belum ada)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(fetchTenantConfig()).resolves.toBeNull();
  });

  it("null saat response !ok", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(notFound()));
    await expect(fetchTenantConfig()).resolves.toBeNull();
  });

  it("null saat shape tidak sesuai (bukan string name/slug)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(okJson({ name: 42, slug: null }))
    );
    await expect(fetchTenantConfig()).resolves.toBeNull();
  });
});
