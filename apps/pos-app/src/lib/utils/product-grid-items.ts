import type { Product } from "~/lib/sales/types";

/**
 * Virtual-grid model for the cash-register product grid: products arrive
 * alphabetically ordered (ORDER BY name), get grouped into letter
 * sections, and chunked into rows matching the responsive column count —
 * the exact item shape createVirtualList expects (flat + sized).
 */

export const GRID_GAP_PX = 14; // gap-3.5
export const HEADER_HEIGHT_PX = 40;

export type GridItem =
  | { kind: "header"; letter: string; size: number; start: number }
  | {
      kind: "row";
      letter: string;
      products: readonly Product[];
      size: number;
      start: number;
    };

/** Viewport-width breakpoints mirror the CSS grid's sm/lg/xl columns. */
export function deriveColumns(viewportWidth: number): number {
  if (viewportWidth >= 1280) {
    return 5;
  }
  if (viewportWidth >= 1024) {
    return 4;
  }
  if (viewportWidth >= 640) {
    return 3;
  }
  return 2;
}

/** Square cards: row height == card width == (contentW - gaps) / cols.
 *  NO rounding: CSS lays the column out at this exact fractional width
 *  (aspect-square height follows), and the ResizeObserver-measured height
 *  must equal the estimate or the layout drifts ~0.5px per row — the
 *  sticky letter then snaps off-target deep in the alphabet. */
export function rowHeight(contentWidth: number, columns: number): number {
  const card =
    (contentWidth - GRID_GAP_PX * (columns - 1)) / Math.max(1, columns);
  return Math.max(80, card);
}

/** Flatten alphabetical sections into virtual-list items with accumulated
 *  starts — identical math to createVirtualList's layout pass, exposed
 *  separately so the floating letter indicator can find section offsets. */
export function toGridItems(
  products: readonly Product[],
  columns: number,
  contentWidth: number
): GridItem[] {
  const rowH = rowHeight(contentWidth, columns);
  const items: GridItem[] = [];
  let start = 0;
  let i = 0;
  while (i < products.length) {
    const letter = sectionLetter(products[i]!.name);
    items.push({ kind: "header", letter, size: HEADER_HEIGHT_PX, start });
    start += HEADER_HEIGHT_PX;
    // Section end first — a row must never cross a letter boundary.
    let end = i;
    while (
      end < products.length &&
      sectionLetter(products[end]!.name) === letter
    ) {
      end += 1;
    }
    while (i < end) {
      const slice = products.slice(i, Math.min(i + columns, end));
      items.push({
        kind: "row",
        letter,
        products: slice,
        size: rowH,
        start,
      });
      start += rowH;
      i += slice.length;
    }
  }
  return items;
}

const LETTER_RE = /^[A-Z]/;

function sectionLetter(name: string): string {
  const c = name.trim().charAt(0).toUpperCase();
  return LETTER_RE.test(c) ? c : "#";
}
