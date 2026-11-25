import { describe, expect, test } from "vitest";
import type { CompletedOrder } from "~/lib/sales/types";
import { formatKitchenTicketText, formatReceiptText } from "../receipt-print";

const order = {
  change: 2000,
  createdAt: new Date("2026-11-25T04:10:00").getTime(),
  id: "TX-20261125-001",
  lines: [
    { name: "Kopi Susu", price: 25_000, qty: 2 },
    { name: "Roti Bakar", price: 20_000, qty: 1 },
  ],
  paid: 100_000,
  payment: { method: "cash" },
  serviceCharge: 0,
  serviceChargeRate: 0,
  subtotal: 70_000,
  tax: 7700,
  taxRate: 0.11,
  total: 77_700,
} as unknown as CompletedOrder;

describe("formatReceiptText", () => {
  test("contains items, totals, payment and change", () => {
    const text = formatReceiptText(order, undefined, {
      address: "Jl. Merdeka No. 10, Sukajadi",
      name: "Warung Bu Tanti",
    });
    expect(text).toContain("Warung Bu Tanti");
    expect(text).toContain("Jl. Merdeka No. 10, Sukajadi");
    expect(text).toContain("UMKM Smart");
    expect(text).toContain("Terima kasih!");
    expect(text).toContain("2x Kopi Susu");
    expect(text).toContain("1x Roti Bakar");
    expect(text).toContain("Subtotal");
    expect(text).toContain("77.700");
    expect(text).toContain("Pajak 11%");
    expect(text).toContain("Tunai");
    expect(text).toContain("Kembali");
    expect(text).toContain("No: TX-20261125-001");
  });

  test("skips zero service/tax rows", () => {
    const text = formatReceiptText({
      ...order,
      serviceCharge: 0,
      serviceChargeRate: 0,
      tax: 0,
      taxRate: 0,
      total: 70_000,
    });
    expect(text).not.toContain("Servis");
    expect(text).not.toContain("Pajak");
  });

  test("multiline footer prints each line centered", () => {
    const text = formatReceiptText(order, {
      headerText: "",
      footerText: "Terima kasih!\n\nSampai jumpa",
      autoPrint: true,
      showTax: true,
    });
    expect(text).toContain("[C]Terima kasih!");
    expect(text).toContain("[C]");
    expect(text).toContain("[C]Sampai jumpa");
    const footerIdx = text.indexOf("[C]Terima kasih!");
    const blankIdx = text.indexOf("[C]", footerIdx + 1);
    expect(text.slice(blankIdx, blankIdx + 3)).toBe("[C]");
    expect(text.slice(blankIdx + 3)).toMatch(/^\n/);
  });

  test("rows fit the 32-column thermal width", () => {
    const text = formatReceiptText(order);
    for (const line of text.split("\n")) {
      // Markup tags are stripped by the printer before rendering.
      const visible = line
        .replace(/\[\/?[A-Za-z]+\]/g, "")
        .replace(/<\/?b>/g, "");
      expect(visible.length).toBeLessThanOrEqual(32);
    }
  });
});

describe("formatKitchenTicketText", () => {
  test("lists items and quantity, no prices", () => {
    const text = formatKitchenTicketText(order);
    expect(text).toContain("2x Kopi Susu");
    expect(text).toContain("1x Roti Bakar");
    expect(text).toContain("Total item: 3");
    expect(text).not.toContain("25.000");
    expect(text).not.toContain("Subtotal");
    expect(text).not.toContain("TOTAL");
  });
});
