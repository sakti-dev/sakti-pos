import { describe, expect, it } from "bun:test";
import { verifyPinHash as appVerifyPinHash } from "../../../../pos-app/src/lib/auth/pin-hash";

const PIN_HASH = /^[0-9a-f]{32}:[0-9a-f]{64}$/;

import { hashPin } from "../../lib/pin-hash";

/**
 * Contract test: the API-side PIN hasher and the POS app's local PIN verifier
 * must stay format- and parameter-compatible (`saltHex:hashHex`, PBKDF2
 * SHA-256, 100k iterations, 256-bit). If either side drifts, staff PINs
 * hashed by one side stop verifying on the other.
 */
describe("PIN hash contract (API hasher <-> app verifier)", () => {
  it("verifies a hash produced by the API hasher", async () => {
    const hash = await hashPin("482913");
    expect(hash).toMatch(PIN_HASH);

    const ok = await appVerifyPinHash(hash, "482913");
    expect(ok).toBe(true);
  });

  it("rejects the wrong PIN against an API-produced hash", async () => {
    const hash = await hashPin("482913");
    const ok = await appVerifyPinHash(hash, "482914");
    expect(ok).toBe(false);
  });

  it("produces a unique salt per hash", async () => {
    const first = await hashPin("482913");
    const second = await hashPin("482913");
    expect(first).not.toEqual(second);
  });

  it("rejects malformed hashes instead of throwing", async () => {
    expect(await appVerifyPinHash("not-a-hash", "482913")).toBe(false);
    expect(await appVerifyPinHash("zz:nothex", "482913")).toBe(false);
  });
});
