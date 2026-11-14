import { describe, expect, it } from "vitest";

describe("@repo/voucher-core", () => {
  it("exposes the voucher payload contract types", async () => {
    const mod = await import("../src/index");
    // types are compile-time; the module should at least import cleanly
    expect(mod).toBeDefined();
  });
});
