import { describe, expect, test } from "vitest";
import {
  formatBaseQty,
  fromBase,
  kindOf,
  normalizeUnit,
  toBase,
  UNIT_KINDS,
  unitLabel,
  unitsForKind,
} from "../units";

describe("unit catalog", () => {
  test("three kinds with their unit codes", () => {
    expect(unitsForKind("mass")).toEqual(["g", "kg"]);
    // Volume includes recipe-only measuring units (sdt/sdm) — they are
    // never stock units, only recipe row dropdown options.
    expect(unitsForKind("volume")).toEqual(["ml", "l", "sdt", "sdm"]);
    expect(unitsForKind("count")).toEqual(["pcs"]);
    expect(UNIT_KINDS).toEqual(["mass", "volume", "count"]);
    expect(kindOf("g")).toBe("mass");
    expect(kindOf("l")).toBe("volume");
    expect(kindOf("pcs")).toBe("count");
  });

  test("DB codes render as friendly UI labels", () => {
    expect(unitLabel("g")).toBe("gr");
    expect(unitLabel("kg")).toBe("Kg");
    expect(unitLabel("ml")).toBe("ml");
    expect(unitLabel("l")).toBe("Liter");
    expect(unitLabel("pcs")).toBe("Pcs");
    // Unknown/legacy string falls back to itself.
    expect(unitLabel("drum")).toBe("drum");
  });
});

describe("conversion to/from base (g/ml/pcs)", () => {
  test("recipe measuring units convert to ml base", () => {
    expect(toBase(2, "sdm")).toBe(30); // 1 sdm = 15 ml
    expect(toBase(1, "sdt")).toBe(5); // 1 sdt = 5 ml
    expect(fromBase(30, "sdm")).toBe(2);
    expect(unitLabel("sdt")).toBe("sdt");
    expect(unitLabel("sdm")).toBe("sdm");
  });

  test("toBase", () => {
    expect(toBase(500, "g")).toBe(500);
    expect(toBase(0.5, "kg")).toBe(500);
    expect(toBase(2, "kg")).toBe(2000);
    expect(toBase(250, "ml")).toBe(250);
    expect(toBase(1.5, "l")).toBe(1500);
    expect(toBase(3, "pcs")).toBe(3);
  });

  test("fromBase", () => {
    expect(fromBase(500, "g")).toBe(500);
    expect(fromBase(500, "kg")).toBe(0.5);
    expect(fromBase(1500, "l")).toBe(1.5);
    expect(fromBase(3, "pcs")).toBe(3);
  });

  test("round trip", () => {
    expect(fromBase(toBase(0.75, "kg"), "kg")).toBe(0.75);
  });

  test("EXHAUSTIVE: every code converts to base and back exactly", () => {
    const samples: [string, number, number][] = [
      // [code, input, expectedBase]
      ["g", 1, 1],
      ["g", 35, 35],
      ["g", 0.5, 0.5],
      ["kg", 1, 1000],
      ["kg", 0.5, 500],
      ["kg", 0.03, 30], // regression: 30 gram = 0,03 kg (bawang putih case)
      ["kg", 2.5, 2500],
      ["ml", 1, 1],
      ["ml", 15, 15],
      ["l", 1, 1000],
      ["l", 0.5, 500],
      ["l", 2, 2000], // regression: brine "punya 2 Liter"
      ["sdt", 1, 5],
      ["sdt", 2, 10],
      ["sdm", 1, 15],
      ["sdm", 2, 30],
      ["sdm", 1.5, 22.5],
      ["pcs", 0, 0],
      ["pcs", 12, 12],
    ];
    for (const [code, input, base] of samples) {
      expect(toBase(input, code as never)).toBe(base);
      expect(fromBase(base, code as never)).toBe(input);
    }
  });

  test("cross-unit consistency: 1 kg = 1000 g, 1 l = 1000 ml, 1 sdm = 3 sdt", () => {
    expect(fromBase(toBase(1, "kg"), "g")).toBe(1000);
    expect(fromBase(toBase(1, "l"), "ml")).toBe(1000);
    expect(toBase(1, "sdm")).toBe(toBase(3, "sdt"));
    // 1 liter in sdm is fractional — must survive float rounding.
    expect(fromBase(1000, "sdm")).toBeCloseTo(66.667, 2);
  });

  test("fractional inputs keep precision (no premature rounding)", () => {
    expect(toBase(0.125, "kg")).toBe(125);
    expect(fromBase(0.125, "kg")).toBeCloseTo(0.000_125, 6);
    expect(toBase(2.25, "l")).toBe(2250);
  });
});

describe("normalizeUnit (legacy free-text → DB code)", () => {
  test("known synonyms map to canonical codes", () => {
    expect(normalizeUnit("g")).toBe("g");
    expect(normalizeUnit("gr")).toBe("g");
    expect(normalizeUnit("gram")).toBe("g");
    expect(normalizeUnit("Gram")).toBe("g");
    expect(normalizeUnit("kg")).toBe("kg");
    expect(normalizeUnit("Kg")).toBe("kg");
    expect(normalizeUnit("kilogram")).toBe("kg");
    expect(normalizeUnit("ml")).toBe("ml");
    expect(normalizeUnit("l")).toBe("l");
    expect(normalizeUnit("Liter")).toBe("l");
    expect(normalizeUnit("liter")).toBe("l");
    expect(normalizeUnit("pcs")).toBe("pcs");
    expect(normalizeUnit("Pcs")).toBe("pcs");
    expect(normalizeUnit("Pcs/Sachet")).toBe("pcs");
    expect(normalizeUnit("biji")).toBe("pcs");
  });

  test("unknown units → null (rendered as-is, never converted)", () => {
    expect(normalizeUnit("drum")).toBeNull();
    expect(normalizeUnit("ons")).toBeNull();
    expect(normalizeUnit("")).toBeNull();
    expect(normalizeUnit("   ")).toBeNull();
    expect(normalizeUnit("kgs")).toBeNull();
  });

  test("case + whitespace insensitive", () => {
    expect(normalizeUnit(" GR ")).toBe("g");
    expect(normalizeUnit("\tKg")).toBe("kg");
    expect(normalizeUnit("LITER")).toBe("l");
  });
});

describe("formatBaseQty (auto-scale display)", () => {
  test("mass scales up to kg at 1000+", () => {
    expect(formatBaseQty(250, "mass")).toEqual({ qty: 250, unit: "g" });
    expect(formatBaseQty(1500, "mass")).toEqual({ qty: 1.5, unit: "kg" });
    expect(formatBaseQty(1000, "mass")).toEqual({ qty: 1, unit: "kg" });
    expect(formatBaseQty(999, "mass")).toEqual({ qty: 999, unit: "g" });
  });

  test("volume scales up to l at 1000+", () => {
    expect(formatBaseQty(500, "volume")).toEqual({ qty: 500, unit: "ml" });
    expect(formatBaseQty(2000, "volume")).toEqual({ qty: 2, unit: "l" });
  });

  test("count never scales", () => {
    expect(formatBaseQty(1500, "count")).toEqual({ qty: 1500, unit: "pcs" });
  });

  test("kind can be derived from any unit code", () => {
    expect(formatBaseQty(1500, kindOf("kg"))).toEqual({ qty: 1.5, unit: "kg" });
    expect(formatBaseQty(1500, kindOf("g"))).toEqual({ qty: 1.5, unit: "kg" });
    expect(formatBaseQty(2000, kindOf("l"))).toEqual({ qty: 2, unit: "l" });
    expect(formatBaseQty(2000, kindOf("ml"))).toEqual({ qty: 2, unit: "l" });
    expect(formatBaseQty(2000, kindOf("sdm"))).toEqual({ qty: 2, unit: "l" });
  });

  test("BOUNDARY: scale flips exactly at 1000", () => {
    for (const v of [0, 1, 500, 999, 999.9]) {
      expect(formatBaseQty(v, "mass").unit).toBe("g");
      expect(formatBaseQty(v, "volume").unit).toBe("ml");
    }
    for (const v of [1000, 1000.1, 9999]) {
      expect(formatBaseQty(v, "mass").unit).toBe("kg");
      expect(formatBaseQty(v, "volume").unit).toBe("l");
    }
    expect(formatBaseQty(0, "mass")).toEqual({ qty: 0, unit: "g" });
  });
});
