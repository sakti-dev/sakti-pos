import { afterEach, describe, expect, it } from "vitest";

import { hotspotClaimParams, hotspotEnv } from "./hotspot-env";

const clearInjection = () => {
  (window as { HOTSPOT?: unknown }).HOTSPOT = undefined;
};

describe(hotspotEnv, () => {
  afterEach(clearInjection);

  it("returns null when nothing was injected (CF-hosted variant)", () => {
    expect(hotspotEnv()).toBeNull();
  });

  it("reads the RouterOS-injected literal vars", () => {
    window.HOTSPOT = {
      error: "",
      linkOrig: "http://192.168.1.1/login?p=abc&sig=def",
      loginOnly: "http://192.168.1.1/login",
    };
    expect(hotspotEnv()?.linkOrig).toBe(
      "http://192.168.1.1/login?p=abc&sig=def"
    );
  });
});

describe(hotspotClaimParams, () => {
  afterEach(clearInjection);

  it("parses p/sig from $(link-orig) — the RouterOS capture path", () => {
    window.HOTSPOT = {
      error: "",
      linkOrig: "http://192.168.1.1/login?p=eyJ0aWQiOiJ3YXJtaW5kbyJ9&sig=AA",
      loginOnly: "http://192.168.1.1/login",
    };
    expect(hotspotClaimParams("?p=other&sig=old")).toStrictEqual({
      p: "eyJ0aWQiOiJ3YXJtaW5kbyJ9",
      sig: "AA",
    });
  });

  it("falls back to the page query when no injection exists (CF variant)", () => {
    expect(hotspotClaimParams("?p=AAA&sig=BBB")).toStrictEqual({
      p: "AAA",
      sig: "BBB",
    });
  });

  it("falls back to the page query when linkOrig carries no p/sig", () => {
    window.HOTSPOT = {
      error: "",
      linkOrig: "http://192.168.1.1/status",
      loginOnly: "http://192.168.1.1/login",
    };
    expect(hotspotClaimParams("?p=AAA&sig=BBB")).toStrictEqual({
      p: "AAA",
      sig: "BBB",
    });
  });

  it("returns null when neither source carries p/sig", () => {
    window.HOTSPOT = {
      error: "",
      linkOrig: "http://192.168.1.1/status",
      loginOnly: "http://192.168.1.1/login",
    };
    expect(hotspotClaimParams("?tanpa=voucher")).toBeNull();
  });
});
