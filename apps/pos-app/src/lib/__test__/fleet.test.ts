import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import dayjs from "dayjs";
import { beforeEach, describe, expect, test } from "vitest";

import {
  appVersion,
  compareSemver,
  daysUntil,
  deriveGateState,
  fleetTelemetryHeaders,
  noteStartupGate,
  SYNC_CONTRACT_DATE,
} from "../fleet";

describe("fleet telemetry", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test("headers carry the contract date; version only when known", async () => {
    const headers = await fleetTelemetryHeaders();
    expect(headers["X-Sync-Contract"]).toBe(SYNC_CONTRACT_DATE);
    // jsdom has no Tauri runtime — the version is UNRESOLVABLE here, so
    // the header must be OMITTED (a phantom ancient build would poison
    // the server's fleet view). On device it resolves and is included.
    expect(headers["X-App-Version"]).toBeUndefined();
    expect(await appVersion()).toBeTruthy();
  });

  test("contract date matches the embedded contract dir", () => {
    // The Rust side embeds packages/sync-contract/generated/<date>/ at
    // compile time (src-tauri/src/lib.rs). The JS constant must name the
    // SAME directory or the server's fleet view and the app's actual
    // contract drift apart silently.
    const generatedDir = join(
      import.meta.dirname,
      "../../../../../packages/sync-contract/generated"
    );
    const dates = readdirSync(generatedDir);
    expect(dates).toContain(SYNC_CONTRACT_DATE);
    expect(
      readFileSync(
        join(generatedDir, SYNC_CONTRACT_DATE, "sync-contract.json"),
        "utf8"
      )
    ).toContain('"version": "2026-12-01"');
  });

  test("lib.rs embeds the same contract dir", () => {
    const libRs = readFileSync(
      join(import.meta.dirname, "../../../src-tauri/src/lib.rs"),
      "utf8"
    );
    expect(libRs).toContain(
      `generated/${SYNC_CONTRACT_DATE}/sync-contract.json`
    );
  });
});

describe("compareSemver", () => {
  test("orders by numeric parts, not string compare", () => {
    expect(compareSemver("1.10.0", "1.9.0")).toBeGreaterThan(0);
    expect(compareSemver("1.4.2", "1.5.0")).toBeLessThan(0);
    expect(compareSemver("0.1.0", "0.1.0")).toBe(0);
    expect(compareSemver("1.0", "1.0.0")).toBe(0);
  });

  test("pre-release suffix is stripped, not silently coerced", () => {
    // 1.4.2-beta1 is NOT newer than 1.4.2 — the F7 footgun.
    expect(compareSemver("1.4.2-beta1", "1.4.2")).toBe(0);
    expect(compareSemver("1.4.2-beta1", "1.4.3")).toBeLessThan(0);
    expect(compareSemver("1.4.2-beta1.2", "1.4.2")).toBe(0);
  });
});

describe("daysUntil", () => {
  test("whole-day diff, negative when past", () => {
    const today = dayjs("2026-12-01");
    expect(daysUntil("2026-12-15", today)).toBe(14);
    expect(daysUntil("2026-12-01", today)).toBe(0);
    expect(daysUntil("2026-11-29", today)).toBe(-2);
  });
});

describe("deriveGateState", () => {
  const today = dayjs("2026-12-01");

  test("app at/above min → no gate", () => {
    expect(deriveGateState("1.5.0", "1.5.0", null, today)).toBeNull();
    expect(deriveGateState("1.6.0", "1.5.0", "2026-11-01", today)).toBeNull();
  });

  test("no deadline → info (never blocked)", () => {
    expect(deriveGateState("1.4.2", "1.5.0", null, today)).toBe("info");
  });

  test("deadline far → info; ≤7 days → warning; past → blocked", () => {
    expect(deriveGateState("1.4.2", "1.5.0", "2027-01-11", today)).toBe("info");
    expect(deriveGateState("1.4.2", "1.5.0", "2026-12-08", today)).toBe(
      "warning"
    );
    expect(deriveGateState("1.4.2", "1.5.0", "2026-12-01", today)).toBe(
      "warning"
    );
    expect(deriveGateState("1.4.2", "1.5.0", "2026-11-30", today)).toBe(
      "blocked"
    );
  });

  test("pre-release current version gates by its base", () => {
    // 1.4.2-beta1 counts AS 1.4.2: equal to a 1.4.2 min (no gate),
    // but genuinely older than a 1.5.0 min.
    expect(deriveGateState("1.4.2-beta1", "1.4.2", "2026-11-30", today)).toBe(
      null
    );
    expect(deriveGateState("1.4.2-beta1", "1.5.0", "2026-11-30", today)).toBe(
      "blocked"
    );
    expect(deriveGateState("1.4.2-beta1", "1.5.0", "2027-01-11", today)).toBe(
      "info"
    );
  });
});

describe("noteStartupGate", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test("unknown version (non-Tauri dev) never arms the gate (F8)", async () => {
    await noteStartupGate("999.0.0", "2026-12-02");
    // The gate is deliberately not armed: a build that cannot know its
    // own version must not be shown an unresolvable block screen.
    expect(localStorage.getItem("sakti:fleet:gate_cache")).toBeNull();
  });

  test("no min version → no-op", async () => {
    await noteStartupGate(null, null);
    expect(localStorage.getItem("sakti:fleet:gate_cache")).toBeNull();
  });
});
