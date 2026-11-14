// biome-ignore-all lint/suspicious/noBitwiseOperators: constant-time compare is built on XOR/OR
import { base64UrlToBytes } from "./codec";
import type { VoucherPayload } from "./index";
import { hmacHex } from "./sign";

export interface VerifyFailure {
  /** 400 = malformed payload, 401 = bad signature or expired */
  code: 400 | 401;
  error: string;
  ok: false;
}

export type VerifyResult =
  | { ok: true; payload: VoucherPayload }
  | VerifyFailure;

const fail = (code: 400 | 401, error: string): VerifyFailure => ({
  code,
  error,
  ok: false,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const validateShape = (
  value: unknown
): { ok: true; payload: VoucherPayload } | VerifyFailure => {
  if (!isRecord(value)) {
    return fail(400, "payload is not a JSON object");
  }
  const stringFields = ["tid", "tx", "nonce"] as const;
  const numberFields = ["dur", "max_s", "exp"] as const;
  for (const field of stringFields) {
    if (typeof value[field] !== "string") {
      return fail(400, `payload field "${field}" must be a string`);
    }
  }
  for (const field of numberFields) {
    if (typeof value[field] !== "number") {
      return fail(400, `payload field "${field}" must be a number`);
    }
  }
  return {
    ok: true,
    payload: {
      dur: value.dur as number,
      exp: value.exp as number,
      max_s: value.max_s as number,
      nonce: value.nonce as string,
      tid: value.tid as string,
      tx: value.tx as string,
    },
  };
};

/** Constant-time hex comparison — no early exit on the first differing char. */
const timingSafeEqualHex = (a: string, b: string): boolean => {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= (a.codePointAt(i) ?? 0) ^ (b.codePointAt(i) ?? 0);
  }
  return diff === 0;
};

/**
 * Verify a claim URL's `p`/`sig` pair: shape → signature (constant-time,
 * over the EXACT `p` string) → expiry. Now-injectable for tests.
 */
export const verifyVoucher = async (
  p: string,
  sig: string,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): Promise<VerifyResult> => {
  let bytes: Uint8Array;
  try {
    bytes = base64UrlToBytes(p);
  } catch {
    return fail(400, "payload is not valid base64url");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return fail(400, "payload is not valid JSON");
  }

  const shape = validateShape(parsed);
  if (!shape.ok) {
    return shape;
  }

  const expected = await hmacHex(secret, p);
  if (!timingSafeEqualHex(expected, sig)) {
    return fail(401, "invalid signature");
  }

  const { payload } = shape;
  if (nowSec >= payload.exp) {
    return fail(401, "voucher expired");
  }
  return { ok: true, payload };
};
