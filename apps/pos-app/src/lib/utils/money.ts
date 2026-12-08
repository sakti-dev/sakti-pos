import { formatRupiah } from "./format";

/** Number of minor units (sen) in 1 Rupiah. */
export const MINOR_UNITS_PER_RUPIAH = 100;

/**
 * Convert a whole-Rupiah amount (e.g. user input) to integer minor units
 * (`*MinorUnits` DB columns). Rounds to avoid IEEE-754 drift.
 *
 * @example rupiahToMinorUnits(8_000) → 800_000
 */
export function rupiahToMinorUnits(rupiah: number): number {
  if (!Number.isFinite(rupiah)) {
    throw new Error(`money: rupiah must be a finite number, got ${rupiah}`);
  }
  return Math.round(rupiah * MINOR_UNITS_PER_RUPIAH);
}

/**
 * Convert stored minor units (`*MinorUnits` DB columns) to Rupiah.
 *
 * @example minorUnitsToRupiah(800_000) → 8_000
 */
export function minorUnitsToRupiah(minorUnits: number): number {
  if (!Number.isFinite(minorUnits)) {
    throw new Error(
      `money: minorUnits must be a finite number, got ${minorUnits}`
    );
  }
  return minorUnits / MINOR_UNITS_PER_RUPIAH;
}

/**
 * Format a stored minor-unit amount (`*MinorUnits`) directly as Rupiah.
 *
 * @example formatRupiahMinor(800_000) → "Rp 8.000"
 */
export function formatRupiahMinor(
  minorUnits: number,
  options?: { prefix?: boolean }
): string {
  return formatRupiah(minorUnitsToRupiah(minorUnits), options);
}
