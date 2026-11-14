import { describe, expect, it, vi } from "vitest";

import { getTenantConfig, postSplit } from "./api";

const okResponse = (body: unknown) =>
  Response.json(body, { headers: { "content-type": "application/json" } });

describe(postSplit, () => {
  it("posts to the split endpoint and returns the result", async () => {
    const fetchImpl = vi.fn<() => Promise<Response>>().mockResolvedValue(
      okResponse({
        accounts: [
          { duration: 60, password: "p87654321", username: "u12345678" },
        ],
        routerHost: "192.168.88.1",
        success: true,
      })
    );

    const result = await postSplit(fetchImpl, {
      p: "abc",
      sig: "sig",
      splitCount: 3,
    });

    expect(fetchImpl.mock.calls[0][0]).toBe("/api/v1/split");
    const init = fetchImpl.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toStrictEqual({
      p: "abc",
      sig: "sig",
      splitCount: 3,
    });
    expect(result.ok).toBeTruthy();
  });

  it("maps error responses to typed codes", async () => {
    const fetchImpl = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValue(
        Response.json(
          { error: "x", success: false },
          { headers: { "content-type": "application/json" }, status: 409 }
        )
      );

    const result = await postSplit(fetchImpl, {
      p: "abc",
      sig: "sig",
      splitCount: 1,
    });
    expect(result).toStrictEqual({
      clientMs: expect.any(Number),
      error: "x",
      ok: false,
      status: 409,
    });
  });

  it("maps network failure to 502", async () => {
    const fetchImpl = vi
      .fn<() => Promise<Response>>()
      .mockRejectedValue(new Error("tunnel down"));
    const result = await postSplit(fetchImpl, {
      p: "abc",
      sig: "sig",
      splitCount: 1,
    });
    expect(result).toStrictEqual({
      clientMs: expect.any(Number),
      error: "router tidak bisa dihubungi",
      ok: false,
      status: 502,
    });
  });
});

describe(getTenantConfig, () => {
  it("fetches the public config", async () => {
    const fetchImpl = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValue(
        okResponse({ name: "Warmindo Titik Temu", routerHost: "192.168.88.1" })
      );
    const config = await getTenantConfig(fetchImpl, "warmindo-titik-temu");
    expect(fetchImpl.mock.calls[0][0]).toBe(
      "/api/v1/tenant/warmindo-titik-temu/config"
    );
    expect(config.name).toBe("Warmindo Titik Temu");
  });
});
