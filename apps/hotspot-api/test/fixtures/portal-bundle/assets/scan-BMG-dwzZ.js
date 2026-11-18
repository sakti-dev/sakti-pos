import { i as e } from "./voucher-history-CLswCdh-.js";

var t = (t, n, r) => {
  let i;
  try {
    i = new URL(t);
  } catch {
    return { error: "Kode yang discan bukan voucher WiFi" };
  }
  if (i.origin !== r) {
    return { error: "Kode ini bukan dari hotspot ini" };
  }
  const [a, o] = i.pathname.split("/").filter(Boolean);
  return !a || o !== "claim"
    ? { error: "Kode yang discan bukan voucher WiFi" }
    : a === n
      ? e(i.search) || { error: "Kode voucher tidak lengkap" }
      : { error: "Voucher ini bukan dari warung ini" };
};

export { t };
