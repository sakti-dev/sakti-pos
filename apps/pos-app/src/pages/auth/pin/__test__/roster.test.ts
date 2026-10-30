import { describe, expect, it } from "vitest";
import { buildRoster, toPinUser } from "../roster";

const STAFF_ROW = {
  hasPin: true,
  id: "s-1",
  name: "Budi Santoso",
  role: "cashier",
};

describe("toPinUser", () => {
  it("maps initials from first and last name", () => {
    expect(toPinUser(STAFF_ROW).initials).toBe("BS");
  });

  it("falls back to the first two letters of a single-word name", () => {
    expect(toPinUser({ ...STAFF_ROW, name: "Budi" }).initials).toBe("BU");
  });

  it("capitalizes the role label", () => {
    expect(toPinUser(STAFF_ROW).role).toBe("Cashier");
  });
});

describe("buildRoster", () => {
  it("maps synced rows as-is", () => {
    expect(buildRoster([STAFF_ROW])).toEqual([toPinUser(STAFF_ROW)]);
  });

  it("returns an empty roster when nothing has synced — never a faked account", () => {
    // An account on the PIN pad must be one verifyPin can authenticate
    // against the local DB. A missing row is recovered by provisioning
    // (baseline pull), not by seeding an entry the DB cannot back.
    expect(buildRoster([])).toEqual([]);
  });
});
