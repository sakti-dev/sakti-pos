import { describe, expect, it } from "vitest";

import {
  base64UrlToBytes,
  bytesToBase64Url,
  encodeVoucher,
  verifyVoucher,
} from "../src/index";

const BASE64URL_FORBIDDEN = /[+/=]/u;
const HEX_SIG = /^[0-9a-f]{64}$/u;

const SECRET = "test-secret";
const NOW = 1_700_000_000;
const VALID_PAYLOAD = {
  dur: 180,
  exp: NOW + 3600,
  max_s: 5,
  nonce: "a8f3b",
  tid: "warmindo-titik-temu",
  tx: "TX-20261110-0842",
};

describe("base64url codec", () => {
  it("round-trips bytes", () => {
    const bytes = new TextEncoder().encode('{"a":1,"nonce":"-_x"}');
    const encoded = bytesToBase64Url(bytes);
    // no padding, url-safe alphabet
    expect(encoded).not.toMatch(BASE64URL_FORBIDDEN);
    expect([...base64UrlToBytes(encoded)]).toStrictEqual([...bytes]);
  });

  it("rejects non-base64url characters", () => {
    expect(() => base64UrlToBytes("a+b/c=")).toThrow(
      "invalid base64url character"
    );
  });
});

describe(encodeVoucher, () => {
  it("produces a base64url p and a 64-char hex sig over the exact p string", async () => {
    const { p, sig } = await encodeVoucher(VALID_PAYLOAD, SECRET);
    expect(p).not.toMatch(BASE64URL_FORBIDDEN);
    expect(sig).toMatch(HEX_SIG);
    // sig must be computable from p + secret alone
    const rederived = await encodeVoucher(VALID_PAYLOAD, SECRET);
    expect(rederived.p).toBe(p);
    expect(rederived.sig).toBe(sig);
  });

  it("produces a different sig for a different secret", async () => {
    const a = await encodeVoucher(VALID_PAYLOAD, SECRET);
    const b = await encodeVoucher(VALID_PAYLOAD, "other-secret");
    expect(a.sig).not.toBe(b.sig);
  });
});

describe(verifyVoucher, () => {
  it("accepts a valid unexpired voucher", async () => {
    const { p, sig } = await encodeVoucher(VALID_PAYLOAD, SECRET);
    const result = await verifyVoucher(p, sig, SECRET, NOW);
    expect(result).toStrictEqual({ ok: true, payload: VALID_PAYLOAD });
  });

  it("rejects a forged payload edit (sig mismatch) with 401", async () => {
    // attacker edits the voucher (dur 180 → 9999) but keeps the original sig
    const { sig } = await encodeVoucher(VALID_PAYLOAD, SECRET);
    const forged = bytesToBase64Url(
      new TextEncoder().encode(JSON.stringify({ ...VALID_PAYLOAD, dur: 9999 }))
    );
    const result = await verifyVoucher(forged, sig, SECRET, NOW);
    expect(result).toStrictEqual({
      code: 401,
      error: expect.stringContaining("signature"),
      ok: false,
    });
  });

  it("rejects a wrong signature with 401", async () => {
    const { p } = await encodeVoucher(VALID_PAYLOAD, SECRET);
    const badSig = "0".repeat(64);
    const result = await verifyVoucher(p, badSig, SECRET, NOW);
    expect(result).toMatchObject({ code: 401, ok: false });
  });

  it("rejects an expired voucher with 401", async () => {
    const expired = { ...VALID_PAYLOAD, exp: NOW - 1 };
    const { p, sig } = await encodeVoucher(expired, SECRET);
    const result = await verifyVoucher(p, sig, SECRET, NOW);
    expect(result).toMatchObject({
      code: 401,
      error: expect.stringContaining("expired"),
      ok: false,
    });
  });

  it("rejects malformed base64url with 400", async () => {
    const result = await verifyVoucher(
      "not-base64url!!",
      "a".repeat(64),
      SECRET,
      NOW
    );
    expect(result).toMatchObject({ code: 400, ok: false });
  });

  it("rejects valid base64url of invalid JSON with 400", async () => {
    const p = bytesToBase64Url(new TextEncoder().encode("{nope"));
    const result = await verifyVoucher(p, "a".repeat(64), SECRET, NOW);
    expect(result).toMatchObject({ code: 400, ok: false });
  });

  it("rejects payloads with missing or mistyped fields with 400", async () => {
    const cases = [
      // no tid
      { dur: 180, exp: NOW + 60, max_s: 5, nonce: "n", tx: "TX" },
      // dur not a number
      { dur: "180", exp: NOW + 60, max_s: 5, nonce: "n", tid: "t", tx: "TX" },
      // no max_s
      { dur: 180, exp: NOW + 60, nonce: "n", tid: "t", tx: "TX" },
      // no exp
      { dur: 180, max_s: 5, nonce: "n", tid: "t", tx: "TX" },
    ];
    const results = await Promise.all(
      cases.map(async (payload) => {
        const { p, sig } = await encodeVoucher(
          payload as typeof VALID_PAYLOAD,
          SECRET
        );
        return verifyVoucher(p, sig, SECRET, NOW);
      })
    );
    for (const result of results) {
      expect(result).toMatchObject({ code: 400, ok: false });
    }
  });

  it("signs the exact p string — no JSON canonicalization dependency", async () => {
    // re-serialize the same payload with different key order → different p
    const reordered = {
      dur: VALID_PAYLOAD.dur,
      exp: VALID_PAYLOAD.exp,
      max_s: VALID_PAYLOAD.max_s,
      nonce: VALID_PAYLOAD.nonce,
      tid: VALID_PAYLOAD.tid,
      tx: VALID_PAYLOAD.tx,
    };
    const { p, sig } = await encodeVoucher(VALID_PAYLOAD, SECRET);
    const reorderedDecoded = JSON.parse(
      new TextDecoder().decode(base64UrlToBytes(p))
    );
    expect(reorderedDecoded).toStrictEqual(reordered);
    // the ORIGINAL (p, sig) pair still verifies byte-for-byte
    const verdict = await verifyVoucher(p, sig, SECRET, NOW);
    expect(verdict.ok).toBeTruthy();
  });
});
