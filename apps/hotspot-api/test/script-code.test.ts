import { describe, expect, it } from "vitest";

import { newScriptCode, SCRIPT_CODE_LENGTH } from "../src/routes/script-code";

describe("newScriptCode (bearer capability untuk GET /script/:code)", () => {
  it("menghasilkan uuid v7 tanpa strip — opaque, unguessable", () => {
    const code = newScriptCode();

    expect(code).toMatch(/^[0-9a-f]{32}$/u);
    expect(code).toHaveLength(SCRIPT_CODE_LENGTH);
    // uuid v7 → versi nibble '7'
    expect(code[12]).toBe("7");
  });

  it("tidak pernah menghasilkan kode yang sama", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i += 1) {
      seen.add(newScriptCode());
    }
    expect(seen.size).toBe(100);
  });
});
