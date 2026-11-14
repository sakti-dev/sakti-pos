import { bytesToBase64Url, bytesToHex } from "./codec";
import type { VoucherPayload } from "./index";

const ENCODER = new TextEncoder();

const { subtle } = crypto;

/** HMAC-SHA256 over a UTF-8 message, hex-encoded. */
export const hmacHex = async (
  secret: string,
  message: string
): Promise<string> => {
  const key = await subtle.importKey(
    "raw",
    ENCODER.encode(secret),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign"]
  );
  const mac = await subtle.sign("HMAC", key, ENCODER.encode(message));
  return bytesToHex(new Uint8Array(mac));
};

/**
 * Canonicalize the payload to the wire string `p` (base64url of compact JSON)
 * and sign the EXACT `p` string — never a re-serialization, so POS and Worker
 * verify byte-identical input by construction (design doc §4).
 */
export const encodeVoucher = async (
  payload: VoucherPayload,
  secret: string
): Promise<{ p: string; sig: string }> => {
  const p = bytesToBase64Url(ENCODER.encode(JSON.stringify(payload)));
  const sig = await hmacHex(secret, p);
  return { p, sig };
};
