import { describe, expect, test } from "vitest";

import { productPriceLine } from "../utils";

describe("productPriceLine", () => {
  const parent = { priceMinorUnits: 0 };
  const range = (min: number, max: number, count = 2) => ({
    min,
    max,
    count,
  });

  test("variant prices all equal → one price", () => {
    expect(productPriceLine(parent, range(500000, 500000))).toBe("Rp 5.000");
  });

  test("variant prices differ → min - max range", () => {
    expect(productPriceLine(parent, range(400000, 500000))).toBe(
      "Rp 4.000 - Rp 5.000"
    );
  });

  test("no variants (or no range) → parent price", () => {
    expect(productPriceLine(parent, undefined)).toBe("Rp 0");
    expect(productPriceLine(parent, { min: 0, max: 0, count: 0 })).toBe("Rp 0");
    expect(
      productPriceLine({ priceMinorUnits: 2500000 }, range(400000, 500000))
    ).toBe("Rp 25.000");
  });
});
