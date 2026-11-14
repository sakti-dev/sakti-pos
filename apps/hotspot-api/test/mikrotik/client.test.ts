import { describe, expect, it } from "vitest";

import { createMikroTik, MikroTikError } from "../../src/mikrotik/client";

const CFG = {
  baseUrl: "http://id-x.tunnel.id:8080",
  password: "secret",
  timeoutMs: 1000,
  user: "hotspot-api",
};

const TIMED_OUT = /timed out/u;

const RECORD = {
  ".id": "*1",
  "limit-uptime": "60m",
  name: "u1",
  password: "pw",
  profile: "voucher_user",
};

const jsonOk = (body: unknown) => Response.json(body, { status: 200 });

const makeFetch = (respond: (url: string, init?: RequestInit) => Response) => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchImpl = ((url: string, init?: RequestInit) => {
    calls.push({ init, url });
    return Promise.resolve(respond(url, init));
  }) as typeof fetch;
  return { calls, fetchImpl };
};

describe(createMikroTik, () => {
  it("createUser PUTs JSON to /rest/ip/hotspot/user with Basic auth", async () => {
    const { calls, fetchImpl } = makeFetch(() => jsonOk({ ...RECORD }));
    const client = createMikroTik({ ...CFG, fetchImpl });

    const created = await client.createUser({
      limitUptime: "60m",
      name: "u1",
      password: "pw",
      profile: "voucher_user",
    });

    expect(created[".id"]).toBe("*1");
    expect(calls[0].url).toBe(
      "http://id-x.tunnel.id:8080/rest/ip/hotspot/user"
    );
    expect(calls[0].init?.method).toBe("PUT");
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers.authorization).toBe(`Basic ${btoa("hotspot-api:secret")}`);
    expect(JSON.parse(calls[0].init?.body as string)).toStrictEqual({
      "limit-uptime": "60m",
      name: "u1",
      password: "pw",
      profile: "voucher_user",
    });
  });

  it("findUser GETs by name and returns null when absent", async () => {
    const { calls, fetchImpl } = makeFetch(() => jsonOk([]));
    const client = createMikroTik({ ...CFG, fetchImpl });

    const found = await client.findUser("u1");
    expect(found).toBeNull();
    expect(calls[0].url).toBe(
      "http://id-x.tunnel.id:8080/rest/ip/hotspot/user?name=u1"
    );
  });

  it("findUser returns the first matching record", async () => {
    const { fetchImpl } = makeFetch(() => jsonOk([RECORD]));
    const client = createMikroTik({ ...CFG, fetchImpl });

    const found = await client.findUser("u1");
    expect(found?.[".id"]).toBe("*1");
  });

  it("upsertUser PATCHes the existing record id when found", async () => {
    const { calls, fetchImpl } = makeFetch((url) => {
      if (url.includes("?name=")) {
        return jsonOk([RECORD]);
      }
      return jsonOk({ ...RECORD, ".id": "*1" });
    });
    const client = createMikroTik({ ...CFG, fetchImpl });

    await client.upsertUser({
      limitUptime: "30m",
      name: "u1",
      password: "newpw",
      profile: "voucher_user",
    });

    const patch = calls.find((c) => c.init?.method === "PATCH");
    expect(patch?.url).toBe(
      "http://id-x.tunnel.id:8080/rest/ip/hotspot/user/*1"
    );
    expect(JSON.parse(patch?.init?.body as string).password).toBe("newpw");
    expect(calls.some((c) => c.init?.method === "POST")).toBeFalsy();
  });

  it("upsertUser PUTs (create) when the user is absent", async () => {
    const { calls, fetchImpl } = makeFetch((url) => {
      if (url.includes("?name=")) {
        return jsonOk([]);
      }
      return jsonOk({ ...RECORD, ".id": "*2" });
    });
    const client = createMikroTik({ ...CFG, fetchImpl });

    await client.upsertUser({
      limitUptime: "30m",
      name: "u2",
      password: "pw",
      profile: "voucher_user",
    });

    expect(calls.some((c) => c.init?.method === "PUT")).toBeTruthy();
    expect(calls.some((c) => c.init?.method === "PATCH")).toBeFalsy();
  });

  it("maps HTTP 401 to MikroTikError", async () => {
    const { fetchImpl } = makeFetch(() =>
      Response.json(
        { message: "invalid user name or password" },
        {
          status: 401,
        }
      )
    );
    const client = createMikroTik({ ...CFG, fetchImpl });

    await expect(
      client.createUser({
        limitUptime: "60m",
        name: "u1",
        password: "pw",
        profile: "voucher_user",
      })
    ).rejects.toStrictEqual(
      new MikroTikError("router rejected credentials", 401)
    );
  });

  it("maps router error JSON to MikroTikError with the router message", async () => {
    const { fetchImpl } = makeFetch(() =>
      Response.json(
        { error: 400, message: "input does not match any value of user" },
        { status: 400 }
      )
    );
    const client = createMikroTik({ ...CFG, fetchImpl });

    await expect(
      client.createUser({
        limitUptime: "60m",
        name: "u1",
        password: "pw",
        profile: "voucher_user",
      })
    ).rejects.toStrictEqual(
      new MikroTikError("input does not match any value of user", 400)
    );
  });

  it("times out when the router never answers", async () => {
    // respects init.signal so AbortSignal.timeout actually rejects it
    const fetchImpl = ((_url: string, init?: RequestInit) => {
      const { promise, reject } = Promise.withResolvers<Response>();
      init?.signal?.addEventListener("abort", () => {
        reject(new DOMException("aborted", "TimeoutError"));
      });
      return promise;
    }) as unknown as typeof fetch;
    const client = createMikroTik({ ...CFG, fetchImpl, timeoutMs: 50 });

    await expect(
      client.createUser({
        limitUptime: "60m",
        name: "u1",
        password: "pw",
        profile: "voucher_user",
      })
    ).rejects.toThrow(TIMED_OUT);
  });
});
