/**
 * umkm-hotspot voucher payload — single source of truth for the wire contract
 * between Sakti POS (signs), the Cloudflare Worker (verifies), and portals
 * (decodes for display).
 *
 * Signature rule (see docs/plans/2026-11-10-mvp-wifi-voucher-split-design.md §4):
 *   sig = HMAC-SHA256(SECRET, p)  where p is the exact base64url string.
 * Never re-serialize the JSON for verification.
 */

export interface VoucherPayload {
  /** tenant slug, matches the URL path segment */
  tid: string;
  /** POS transaction ID, unique */
  tx: string;
  /** total Wi-Fi duration granted, in minutes */
  dur: number;
  /** maximum devices the pass can be split across */
  max_s: number;
  /** unix seconds — voucher is dead after this */
  exp: number;
  /** random nonce for uniqueness */
  nonce: string;
}

export interface ChildAccount {
  username: string;
  password: string;
  /** minutes per device */
  duration: number;
}

export { base64UrlToBytes, bytesToBase64Url, bytesToHex } from "./codec";
export { encodeVoucher, hmacHex } from "./sign";
export { verifyVoucher } from "./verify";
export type { VerifyFailure, VerifyResult } from "./verify";
