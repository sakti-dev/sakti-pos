import { parseClaimParams } from "./claim-params";

export type ScanResult = { p: string; sig: string } | { error: string };

/**
 * Interpret decoded QR text. The QR holds a full claim URL; it must point at
 * this platform's origin, carry the SAME tenant slug as the page, and include
 * p + sig. Anything else is a foreign or broken code.
 */
export const claimFromScannedText = (
  scannedText: string,
  currentTid: string,
  expectedOrigin: string
): ScanResult => {
  let url: URL;
  try {
    url = new URL(scannedText);
  } catch {
    return { error: "Kode yang discan bukan voucher WiFi" };
  }
  if (url.origin !== expectedOrigin) {
    return { error: "Kode ini bukan dari hotspot ini" };
  }
  const segments = url.pathname.split("/").filter(Boolean);
  const [tid, page] = segments;
  if (!tid || page !== "claim") {
    return { error: "Kode yang discan bukan voucher WiFi" };
  }
  if (tid !== currentTid) {
    return { error: "Voucher ini bukan dari warung ini" };
  }
  const params = parseClaimParams(url.search);
  if (!params) {
    return { error: "Kode voucher tidak lengkap" };
  }
  return params;
};
