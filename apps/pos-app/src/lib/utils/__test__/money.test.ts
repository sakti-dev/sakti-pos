import { describe, expect, it } from "vitest";
import {
  formatRupiahMinor,
  minorUnitsToRupiah,
  rupiahToMinorUnits,
} from "../money";

const RP_8000_PATTERN = /Rp\s?8\.000/;

describe("money helpers", () => {
  it("converts whole Rupiah to minor units", () => {
    expect(rupiahToMinorUnits(8000)).toBe(800_000);
    expect(rupiahToMinorUnits(0)).toBe(0);
    expect(rupiahToMinorUnits(-5000)).toBe(-500_000);
  });

  it("rounds floating-point Rupiah values cleanly", () => {
    expect(rupiahToMinorUnits(19.99)).toBe(1999);
  });

  it("converts minor units to Rupiah", () => {
    expect(minorUnitsToRupiah(800_000)).toBe(8000);
    expect(minorUnitsToRupiah(0)).toBe(0);
    expect(minorUnitsToRupiah(-500_000)).toBe(-5000);
  });

  it("formats minor units as Rupiah", () => {
    expect(formatRupiahMinor(800_000)).toMatch(RP_8000_PATTERN);
    expect(formatRupiahMinor(800_000, { prefix: false })).toBe("8.000");
  });

  it("throws on non-finite inputs", () => {
    expect(() => rupiahToMinorUnits(Number.NaN)).toThrow();
    expect(() => minorUnitsToRupiah(Number.POSITIVE_INFINITY)).toThrow();
  });
});
