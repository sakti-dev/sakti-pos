const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/**
 * Format a number as Rupiah.
 *
 * @example fmtRupiah(68_000) → "Rp 68.000"
 * @example fmtRupiah(68_000, { prefix: false }) → "68.000"
 */
/** Price line for listing rows: variant products keep 0 on the parent
    row — render the variant price range instead (one price when all
    variants share it, a span otherwise). */
export function productPriceLine(
  product: { priceMinorUnits: number },
  range?: { min: number; max: number; count: number }
): string {
  if (product.priceMinorUnits === 0 && range && range.count > 0) {
    const min = formatRupiah(range.min / 100);
    if (range.min === range.max) {
      return min;
    }
    return `${min} - ${formatRupiah(range.max / 100)}`;
  }
  return formatRupiah(product.priceMinorUnits / 100);
}

export const formatRupiah = (
  n: number,
  { prefix = true }: { prefix?: boolean } = {}
): string => {
  const s = rupiah.format(n);
  return prefix ? s : s.replace("Rp", "").trimStart();
};

/**
 * Format a MINOR-unit amount ( rupiah × 100 ) as rupiah. Use this for any
 * value ending in MinorUnits — the ÷100 lives HERE so call sites can't
 * forget it (a missed ÷100 renders 100× too large, e.g. "Rp 14.000"
 * instead of "Rp 140").
 *
 * @example formatRupiahMinor(6_800_000) → "Rp 68.000"
 */
export const formatRupiahMinor = (minor: number): string =>
  formatRupiah(minor / 100);

/**
 * Format an array of item names, truncating with "+N lagi" when long.
 *
 * @example formatItems(["A", "B", "C", "D"]) → "A, B +2 lagi"
 */
export const formatItems = (items: readonly string[]): string => {
  if (items.length > 2) {
    return `${items.slice(0, 2).join(", ")} +${items.length - 2} lagi`;
  }
  return items.join(", ");
};
