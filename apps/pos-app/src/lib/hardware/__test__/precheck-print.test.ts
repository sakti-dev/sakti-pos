import { describe, expect, test } from "vitest";

import { formatPrecheckText } from "../precheck-print";

describe("formatPrecheckText", () => {
  const data = {
    tableName: "M3",
    label: "ORD-42",
    items: [
      {
        label: "Ayam Goreng",
        qty: 2,
        subtotalMinorUnits: 3_600_000,
      },
      {
        label: "Es Teh — Jumbo",
        qty: 1,
        subtotalMinorUnits: 800_000,
      },
    ],
  };

  test("prints the pre-check title, table and order label", () => {
    const text = formatPrecheckText(data);
    expect(text).toContain("DAFTAR PESANAN");
    expect(text).toContain("M3");
    expect(text).toContain("ORD-42");
  });

  test("every item line shows qty, name and subtotal", () => {
    const text = formatPrecheckText(data);
    expect(text).toContain("2x Ayam Goreng");
    expect(text).toContain("36.000");
    expect(text).toContain("1x Es Teh — Jumbo");
    expect(text).toContain("8.000");
  });

  test("total line sums all subtotals and marks unpaid", () => {
    const text = formatPrecheckText(data);
    expect(text).toContain("TOTAL");
    expect(text).toContain("44.000");
    expect(text).toContain("BELUM DIBAYAR");
    expect(text).not.toContain("Tunai");
    expect(text).not.toContain("QRIS");
  });

  test("long item names do not push the subtotal off the line", () => {
    const text = formatPrecheckText({
      ...data,
      items: [
        {
          label: "Ayam Bakar Madu Spesial Rumahan Super Jumbo Mega",
          qty: 3,
          subtotalMinorUnits: 15_000_000,
        },
      ],
    });
    const lines = text.split("\n");
    const priceLine = lines.find((l) => l.includes("150.000"))!;
    expect(priceLine.length).toBeLessThanOrEqual(32);
    expect(lines.some((l) => l.includes("3x Ayam Bakar"))).toBe(true);
  });
});
