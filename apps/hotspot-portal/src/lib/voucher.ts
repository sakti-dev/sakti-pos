import type { VoucherPayload } from "@repo/voucher-core";

export interface ParsedVoucher {
  expired: false;
  params: { p: string; sig: string };
  payload: VoucherPayload;
}

export interface VoucherParseFailure {
  error: string;
  expired?: true;
  params?: { p: string; sig: string };
  payload?: VoucherPayload;
}

export type VoucherParseResult = ParsedVoucher | VoucherParseFailure;

/** base64url (no padding) → object; null when malformed or shape-invalid. */
export const decodePayload = (p: string): VoucherPayload | null => {
  try {
    const base64 = p.replaceAll("-", "+").replaceAll("_", "/");
    const json = atob(base64);
    const payload = JSON.parse(json) as VoucherPayload;
    const shapeValid =
      typeof payload.tid === "string" &&
      payload.tid.length > 0 &&
      typeof payload.tx === "string" &&
      payload.tx.length > 0 &&
      typeof payload.dur === "number" &&
      payload.dur > 0 &&
      typeof payload.max_s === "number" &&
      payload.max_s > 0 &&
      typeof payload.exp === "number" &&
      payload.exp > 0 &&
      typeof payload.nonce === "string" &&
      payload.nonce.length > 0;
    return shapeValid ? payload : null;
  } catch {
    return null;
  }
};

/** Full parse + shape + expiry validation, in Indonesian failure copy. */
export const voucherFromParams = (
  params: { p: string; sig: string } | null,
  nowSec: number
): VoucherParseResult => {
  if (!params) {
    return { error: "Kode voucher tidak lengkap" };
  }
  const payload = decodePayload(params.p);
  if (!payload) {
    return { error: "Kode voucher tidak bisa dibaca" };
  }
  if (nowSec > payload.exp) {
    return {
      error: "Voucher sudah kadaluarsa",
      expired: true,
      params,
      payload,
    };
  }
  return { expired: false, params, payload };
};

export const minutesPerDevice = (dur: number, splitCount: number): number =>
  Math.floor(dur / splitCount);

// biome-ignore lint/performance/noBarrelFile: deliberate package entry point
export { parseClaimParams } from "./claim-params";
