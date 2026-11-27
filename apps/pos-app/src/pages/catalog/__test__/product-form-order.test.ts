import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";

/**
 * Regression guard for the navigation freeze: a memo created ABOVE the
 * declarations it reads (`q`, `allGroups`, `groupMatches`) evaluates its
 * getter eagerly and hits a TDZ ReferenceError, killing the whole page
 * render — the product form became unreachable and every click died.
 *
 * Order rule: the inputs (signals + q/allGroups helpers) must be declared
 * before any memo that reads them.
 */
const source = readFileSync(
  resolve(process.cwd(), "src/pages/catalog/product-form.tsx"),
  "utf8"
);

const positionOf = (needle: string): number => {
  const pos = source.indexOf(needle);
  expect(pos, `declaration not found in source: ${needle}`).toBeGreaterThanOrEqual(0);
  return pos;
};

describe("product form declaration order (TDZ regression guard)", () => {
  test("q/allGroups helpers are declared before the memos that read them", () => {
    const qPos = positionOf("const q = () => groupQuery().toLowerCase().trim();");
    const allGroupsPos = positionOf(
      "const allGroups = () => groupsQuery.data() ?? [];"
    );
    const memoPositions = [
      positionOf("const attachedGroupNames = createMemo("),
      positionOf("const dialogGroups = createMemo("),
      positionOf("const groupMatches = createMemo("),
      positionOf("const hasExactGroup = createMemo("),
    ];

    for (const memoPos of memoPositions) {
      expect(qPos, "q must be declared before every memo reading it").toBeLessThan(
        memoPos
      );
      expect(
        allGroupsPos,
        "allGroups must be declared before every memo reading it"
      ).toBeLessThan(memoPos);
    }
  });
});
