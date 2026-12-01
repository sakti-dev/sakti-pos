import { describe, expect, test } from "vitest";

import type { Product } from "~/lib/sales/types";
import {
  deriveColumns,
  type GridItem,
  resolveStickyLetter,
  toGridItems,
} from "../product-grid-items";

const p = (name: string): Product => ({
  categoryId: null,
  id: `id-${name}`,
  imageAssetId: null,
  name,
  price: 0,
});

describe("deriveColumns", () => {
  test("mirrors the grid's tailwind breakpoints (sm/lg/xl)", () => {
    expect(deriveColumns(360)).toBe(2);
    expect(deriveColumns(640)).toBe(3);
    expect(deriveColumns(1024)).toBe(4);
    expect(deriveColumns(1280)).toBe(5);
    expect(deriveColumns(1920)).toBe(5);
  });
});

describe("toGridItems", () => {
  const products = [
    p("Ayam Goreng"),
    p("Bakso"),
    p("Es Teh"),
    p("Es Jeruk"),
    p("Soto"),
    p("Sate"),
    p("Seblak"),
  ];

  test("groups alphabetically with one header per letter", () => {
    const items = toGridItems(products, 2, 160);
    const headers = items.filter((i): i is GridItem => i.kind === "header");
    expect(headers.map((h) => h.letter)).toEqual(["A", "B", "E", "S"]);
  });

  test("chunks rows by column count", () => {
    const items = toGridItems(products, 2, 160);
    const rows = items.filter((i) => i.kind === "row");
    // A:1 B:1 E:2 S:3 → rows of ≤2: [A],[B],[E×2],[S×2],[S×1]
    expect(rows.map((r) => r.products.map((x) => x.name))).toEqual([
      ["Ayam Goreng"],
      ["Bakso"],
      ["Es Teh", "Es Jeruk"],
      ["Soto", "Sate"],
      ["Seblak"],
    ]);
  });

  test("row height estimate is the square card width", () => {
    // 2 cols, content width 334 → card ≈ (334-14)/2 = 160
    const items = toGridItems(products, 2, 334);
    const row = items.find((i) => i.kind === "row")!;
    expect(row.size).toBe(160);
    const header = items.find((i) => i.kind === "header")!;
    expect(header.size).toBeGreaterThan(0);
    expect(header.size).toBeLessThan(row.size);
  });

  test("single product → single section, no crash", () => {
    const items = toGridItems([p("Mie Ayam")], 4, 200);
    expect(items).toHaveLength(2);
    expect(items[0]!.kind).toBe("header");
    expect(items[1]!.kind).toBe("row");
  });

  test("empty list → no items", () => {
    expect(toGridItems([], 2, 160)).toEqual([]);
  });
});

describe("resolveStickyLetter", () => {
  const offsets = [
    { letter: "J", start: 2400 },
    { letter: "K", start: 2680 },
    { letter: "L", start: 3400 },
  ];

  test("slice has headers: last header at-or-above the viewport wins", () => {
    const resolved = resolveStickyLetter(
      [
        { entry: { start: 2680 }, item: { kind: "header", letter: "K", start: 2680, size: 40 } },
        { entry: { start: 2720 }, item: { kind: "row", letter: "K", start: 2720, size: 220, products: [] } },
        { entry: { start: 3400 }, item: { kind: "header", letter: "L", start: 3400, size: 40 } },
      ],
      offsets,
      2800
    );
    expect(resolved?.letter).toBe("K");
    expect(resolved?.nextHeaderStart).toBe(3400);
  });

  test("REGRESSION: slice without headers deep in K falls back to K, not the last header of earlier sections", () => {
    // Visible window starts past the K header (only rows rendered) — the
    // estimated letterOffsets fallback must resolve K.
    const resolved = resolveStickyLetter(
      [
        { entry: { start: 2900 }, item: { kind: "row", letter: "K", start: 2900, size: 220, products: [] } },
        { entry: { start: 3120 }, item: { kind: "row", letter: "K", start: 3120, size: 220, products: [] } },
      ],
      offsets,
      2800
    );
    expect(resolved?.letter).toBe("K");
  });
});
