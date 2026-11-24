import { describe, expect, test } from "vitest";
import { parseTargetMs } from "../parse-target";

/**
 * Free-unit target input: bare numbers are minutes, s/m/h suffixes override,
 * compound values like "1h30m" accumulate. Anything else is rejected so the
 * formisch validator can show "Format salah. Contoh: 9, 50s, 1h30m".
 */
describe("parseTargetMs", () => {
  test("bare number = minutes", () => {
    expect(parseTargetMs("9")).toBe(540_000);
  });

  test("suffixes", () => {
    expect(parseTargetMs("9m")).toBe(540_000);
    expect(parseTargetMs("50s")).toBe(50_000);
    expect(parseTargetMs("1h")).toBe(3_600_000);
  });

  test("compound accumulates", () => {
    expect(parseTargetMs("1h30m")).toBe(5_400_000);
    expect(parseTargetMs("2h15s")).toBe(2 * 3_600_000 + 15_000);
  });

  test("whitespace tolerant", () => {
    expect(parseTargetMs(" 9m ")).toBe(540_000);
    expect(parseTargetMs("1h 30m")).toBe(5_400_000);
  });

  test("rejects garbage", () => {
    expect(parseTargetMs("")).toBeNull();
    expect(parseTargetMs("abc")).toBeNull();
    expect(parseTargetMs("1g")).toBeNull();
    expect(parseTargetMs("9x")).toBeNull();
    expect(parseTargetMs("m")).toBeNull();
    expect(parseTargetMs("0")).toBeNull();
    expect(parseTargetMs("0m")).toBeNull();
    expect(parseTargetMs("-5")).toBeNull();
  });
});
