/**
 * Preset unit catalog — the single source of truth for ingredient units.
 *
 * DB stores SHORT CODES ("g", "kg", "ml", "l", "pcs"); the UI renders
 * friendly labels ("gr", "Kg", "Liter", "ml", "Pcs"). All quantities are
 * stored in BASE units (mass → g, volume → ml, count → pcs) so no math
 * ever converts at read time — conversion happens only at input/display.
 * Legacy free-text units normalize to a code; unknown strings pass
 * through unconverted ("other") so old data never breaks.
 */

export type UnitKind = "count" | "mass" | "volume";

export type UnitCode = "g" | "kg" | "l" | "ml" | "pcs" | "sdm" | "sdt";

export const UNIT_KINDS: readonly UnitKind[] = ["mass", "volume", "count"];

const UNITS_BY_KIND: Readonly<Record<UnitKind, readonly UnitCode[]>> = {
  count: ["pcs"],
  mass: ["g", "kg"],
  // sdt/sdm are RECIPE-ONLY measuring units (never stock units).
  volume: ["ml", "l", "sdt", "sdm"],
};

/** Friendly UI labels keyed by DB code. */
const UNIT_LABELS: Readonly<Record<UnitCode, string>> = {
  g: "gr",
  kg: "Kg",
  l: "Liter",
  ml: "ml",
  pcs: "Pcs",
  sdm: "sdm",
  sdt: "sdt",
};

const KIND_OF_UNIT: Readonly<Record<UnitCode, UnitKind>> = {
  g: "mass",
  kg: "mass",
  l: "volume",
  ml: "volume",
  pcs: "count",
  sdm: "volume",
  sdt: "volume",
};

/** Factor to multiply by to reach the kind's base unit (g/ml/pcs). */
const TO_BASE_FACTOR: Readonly<Record<UnitCode, number>> = {
  g: 1,
  kg: 1000,
  l: 1000,
  ml: 1,
  pcs: 1,
  sdm: 15,
  sdt: 5,
};

const BASE_UNIT: Readonly<Record<UnitKind, UnitCode>> = {
  count: "pcs",
  mass: "g",
  volume: "ml",
};

/** Legacy free-text → canonical code. Case/synonym tolerant. */
const SYNONYMS: Readonly<Record<string, UnitCode>> = {
  sdm: "sdm",
  "sendok makan": "sdm",
  sdt: "sdt",
  "sendok teh": "sdt",
  tbsp: "sdm",
  tsp: "sdt",
  biji: "pcs",
  g: "g",
  gr: "g",
  gram: "g",
  kg: "kg",
  kilo: "kg",
  kilogram: "kg",
  l: "l",
  liter: "l",
  ml: "ml",
  pc: "pcs",
  pcs: "pcs",
  "pcs/sachet": "pcs",
  sachet: "pcs",
};

export const unitsForKind = (kind: UnitKind): readonly UnitCode[] =>
  UNITS_BY_KIND[kind];

export const kindOf = (code: UnitCode): UnitKind => KIND_OF_UNIT[code];

export const unitLabel = (code: string): string =>
  UNIT_LABELS[code as UnitCode] ?? code;

/** qty expressed in `unit` → base units (g/ml/pcs). */
export const toBase = (qty: number, unit: UnitCode): number =>
  qty * TO_BASE_FACTOR[unit];

/** Base units (g/ml/pcs) → qty expressed in `unit`. */
export const fromBase = (baseQty: number, unit: UnitCode): number =>
  baseQty / TO_BASE_FACTOR[unit];

/**
 * Legacy/normalized free text → UnitCode, or null when unknown.
 * Unknown units are rendered verbatim and never converted.
 */
export const normalizeUnit = (raw: string): UnitCode | null => {
  const key = raw.trim().toLowerCase();
  return SYNONYMS[key] ?? null;
};

/**
 * Human display for a base quantity: auto-scales to the largest unit
 * that keeps the number ≥ 1 (g→kg, ml→l). Count never scales. Pass a
 * UnitKind (or any unit code of that kind) to force the kind.
 */
export const formatBaseQty = (
  baseQty: number,
  kind: UnitKind
): { qty: number; unit: UnitCode } => {
  if (kind === "count") {
    return { qty: baseQty, unit: "pcs" };
  }
  if (baseQty >= 1000) {
    return { qty: baseQty / 1000, unit: kind === "volume" ? "l" : "kg" };
  }
  return { qty: baseQty, unit: BASE_UNIT[kind] };
};
