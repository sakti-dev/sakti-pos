import { describe, expect, it } from "vitest";

import {
  minutesPerDevice,
  parseClaimParams,
  voucherFromParams,
} from "./voucher";

// base64url of the canonical payload JSON (no padding)
const BASE64_PAD = /[=]+$/u;

const encode = (payload: object) =>
  btoa(JSON.stringify(payload))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(BASE64_PAD, "");

const NOW = 1_800_000_000;
const payload = {
  dur: 180,
  exp: NOW + 3600,
  max_s: 5,
  nonce: "a8f3b",
  tid: "warmindo-titik-temu",
  tx: "TX-20261110-0842",
};

describe(parseClaimParams, () => {
  it("extracts p and sig from a query string", () => {
    const search = "?p=abc&sig=deadbeef";
    expect(parseClaimParams(search)).toStrictEqual({
      p: "abc",
      sig: "deadbeef",
    });
  });

  it("returns null when p or sig missing", () => {
    expect(parseClaimParams("?p=abc")).toBeNull();
    expect(parseClaimParams("?sig=deadbeef")).toBeNull();
    expect(parseClaimParams("")).toBeNull();
  });
});

describe(voucherFromParams, () => {
  it("decodes a valid, unexpired payload", () => {
    const result = voucherFromParams({ p: encode(payload), sig: "sig" }, NOW);
    expect(result).toMatchObject({
      expired: false,
      payload: { dur: 180, max_s: 5, tid: "warmindo-titik-temu" },
    });
  });

  it("rejects malformed base64", () => {
    const result = voucherFromParams({ p: "!!!", sig: "sig" }, NOW);
    expect("error" in result && result.error).toBeTruthy();
  });

  it("rejects JSON missing fields", () => {
    const bad = encode({ tid: "x" });
    const result = voucherFromParams({ p: bad, sig: "sig" }, NOW);
    expect("error" in result && result.error).toBeTruthy();
  });

  it("flags expired", () => {
    const result = voucherFromParams(
      { p: encode(payload), sig: "sig" },
      payload.exp + 1
    );
    expect(result.expired).toBeTruthy();
    expect("error" in result && result.error).toBeTruthy();
  });
});

describe(minutesPerDevice, () => {
  it("floors the division", () => {
    expect(minutesPerDevice(180, 3)).toBe(60);
    expect(minutesPerDevice(180, 4)).toBe(45);
    expect(minutesPerDevice(100, 3)).toBe(33);
  });
});
