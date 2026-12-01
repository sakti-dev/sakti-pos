import { getVersion } from "@tauri-apps/api/app";
import dayjs from "dayjs";
import { createMemo, createSignal } from "solid-js";
import { createLogger } from "~/lib/utils/logger";

/**
 * Fleet deployment telemetry + update gate (see skill:
 * sakti-pos-fleet-deployment).
 *
 * Every sync request identifies WHICH build is talking — the app version
 * and the sync-contract date embedded into that build — so the server can
 * aggregate the fleet per version and time-box compatibility adapters by
 * evidence instead of guessing whether users have updated.
 *
 * The gate is a FORCING FUNCTION, not data protection: sync keeps running
 * while it shows (server rejection + the adapter window are the real
 * walls), and it escalates purely by deadline proximity:
 * info (>7 days or no deadline) → warning (≤7 days) → blocked (past).
 */
const fleetLogger = createLogger({ domain: "SYNC", module: "fleet" });

/** MUST match the directory embedded in src-tauri/src/lib.rs — a guard
 *  test in src/lib/__test__/fleet.test.ts pins both sides together. */
export const SYNC_CONTRACT_DATE = "2026-12-01";

const FALLBACK_APP_VERSION = "0.1.0";
const GATE_CACHE_KEY = "sakti:fleet:gate_cache";
const SNOOZE_KEY = "sakti:fleet:snooze_until";
const RECHECK_INTERVAL_MS = 15 * 60 * 1000;
const WARNING_DAYS = 7;

let cachedAppVersion: string | null = null;
/** False when the version could not be resolved (non-Tauri dev): such a
 *  build must NEVER trip the gate and must not poison fleet telemetry. */
let versionKnown = false;

/** Reactive view of the resolved version — the overlay displays it. */
const [currentVersion, setCurrentVersion] = createSignal(FALLBACK_APP_VERSION);

export { currentVersion };

/** Tauri exposes the package version; plain-web dev has no Tauri runtime,
 *  so that path falls back to the version pinned in tauri.conf.json. */
export async function appVersion(): Promise<string> {
  if (cachedAppVersion !== null) {
    return cachedAppVersion;
  }
  try {
    cachedAppVersion = (await getVersion()) ?? FALLBACK_APP_VERSION;
    versionKnown = true;
    setCurrentVersion(cachedAppVersion);
  } catch {
    cachedAppVersion = FALLBACK_APP_VERSION;
    versionKnown = false;
    fleetLogger.warn("app_version_unresolvable", {});
  }
  return cachedAppVersion;
}

/** Sent alongside Authorization on every sync client — pass the result
 *  into the same `setHeaders` call, never a second call (the header
 *  store updates atomically per call). The version header is omitted
 *  when unresolvable instead of reporting a phantom ancient build. */
export async function fleetTelemetryHeaders(): Promise<Record<string, string>> {
  const version = await appVersion();
  return {
    ...(versionKnown ? { "X-App-Version": version } : {}),
    "X-Sync-Contract": SYNC_CONTRACT_DATE,
  };
}

/** Numeric semver compare ("1.10" > "1.9"; missing parts = 0).
 *  Grammar: bare X.Y.Z — a `-pre` suffix is stripped so 1.4.2-beta1 is
 *  treated as 1.4.2 (equal, NOT newer). */
export function compareSemver(a: string, b: string): number {
  const parts = (v: string): number[] =>
    v
      .split("-")[0]!
      .split(".")
      .map((p) => Number.parseInt(p, 10) || 0);
  const pa = parts(a);
  const pb = parts(b);
  const length = Math.max(pa.length, pb.length);
  for (let i = 0; i < length; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

/** Whole days from today until an ISO date ("YYYY-MM-DD"); negative when
 *  the date is past. */
export function daysUntil(isoDate: string, today = dayjs()): number {
  return dayjs(isoDate).startOf("day").diff(today.startOf("day"), "day");
}

/** Deadline-driven escalation. Null = the running app is not outdated. */
export function deriveGateState(
  currentVersion: string,
  minVersion: string,
  deadline: string | null,
  today = dayjs()
): "info" | "warning" | "blocked" | null {
  if (compareSemver(currentVersion, minVersion) >= 0) {
    return null;
  }
  if (!deadline) {
    return "info";
  }
  const days = daysUntil(deadline, today);
  if (days < 0) {
    return "blocked";
  }
  return days <= WARNING_DAYS ? "warning" : "info";
}

interface GateCache {
  deadline: string | null;
  minVersion: string;
}

function readGateCache(): GateCache | null {
  try {
    const raw = localStorage.getItem(GATE_CACHE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<GateCache>;
    if (typeof parsed.minVersion !== "string") {
      return null;
    }
    return {
      deadline: typeof parsed.deadline === "string" ? parsed.deadline : null,
      minVersion: parsed.minVersion,
    };
  } catch {
    return null;
  }
}

const [gateData, setGateData] = createSignal<GateCache | null>(null);
const [snoozeUntil, setSnoozeUntil] = createSignal<number>(
  Number(localStorage.getItem(SNOOZE_KEY) ?? 0)
);

/** Feed the gate payload (from /startup or /fleet/gate). The gate only
 *  trips when the RUNNING app is genuinely resolvable-and-older; equal,
 *  newer, or unknown versions are no-ops. Persists for offline re-use. */
export async function noteStartupGate(
  minAppVersion: string | null | undefined,
  deadline: string | null | undefined
): Promise<void> {
  if (!minAppVersion) {
    return;
  }
  const current = await appVersion();
  if (!versionKnown) {
    fleetLogger.warn("update_gate_skipped_version_unknown", {
      min_version: minAppVersion,
    });
    return;
  }
  const gate: GateCache = {
    deadline: deadline ?? null,
    minVersion: minAppVersion,
  };
  setGateData(gate);
  localStorage.setItem(GATE_CACHE_KEY, JSON.stringify(gate));
  if (deriveGateState(current, gate.minVersion, gate.deadline) !== null) {
    fleetLogger.warn("update_gate_tripped", {
      current_version: current,
      deadline: gate.deadline,
      min_version: minAppVersion,
    });
  }
}

/** Pull the gate again without a full startup handshake — the channel
 *  that keeps mid-session (F3) and degraded-startup (F2) devices covered. */
export async function refreshGate(): Promise<void> {
  const { eden } = await import("~/lib/api/eden");
  try {
    const result = await eden.api.v1.fleet.gate.get();
    const data = result.data;
    if (result.error || !data || "error" in data) {
      throw new Error(
        `fleet gate failed: ${String(result.error ?? "no data")}`
      );
    }
    await noteStartupGate(data.minAppVersion ?? null, data.deadline ?? null);
  } catch (error) {
    fleetLogger.warn("gate_refresh_failed", {
      reason: error instanceof Error ? error.message : String(error),
    });
    // Offline / degraded: fall back to the last known gate so a flaky
    // device is never silently un-gated (the F2 cohort).
    const cached = readGateCache();
    if (cached && !gateData()) {
      await noteStartupGate(cached.minVersion, cached.deadline);
    }
  }
}

let monitorStarted = false;

/** Start the periodic + on-resume re-check. Call once from app root. */
export function startGateMonitor(): void {
  if (monitorStarted) {
    return;
  }
  monitorStarted = true;
  const recheck = (): void => {
    refreshGate().catch(() => undefined);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      recheck();
    }
  });
  setInterval(recheck, RECHECK_INTERVAL_MS);
}

export function snoozeGate(durationMs: number): void {
  const until = Date.now() + durationMs;
  setSnoozeUntil(until);
  localStorage.setItem(SNOOZE_KEY, String(until));
}

export const SNOOZE_HOUR_MS = 60 * 60 * 1000;
export const SNOOZE_DAY_MS = 24 * SNOOZE_HOUR_MS;

export interface ActiveGate {
  daysLeft: number | null;
  deadline: string | null;
  minVersion: string;
  state: "info" | "warning" | "blocked";
}

/** What the overlay should show right now, or null. Snooze suppresses
 *  info/warning — a BLOCKED gate is never snoozable. */
export const activeGate = createMemo<ActiveGate | null>(() => {
  const gate = gateData();
  if (!gate) {
    return null;
  }
  const state = deriveGateState(
    cachedAppVersion ?? FALLBACK_APP_VERSION,
    gate.minVersion,
    gate.deadline
  );
  if (state === null) {
    return null;
  }
  if (state !== "blocked" && snoozeUntil() > Date.now()) {
    return null;
  }
  return {
    deadline: gate.deadline,
    daysLeft: gate.deadline ? daysUntil(gate.deadline) : null,
    minVersion: gate.minVersion,
    state,
  };
});

/** Where the new APK lives (build-time env, like VITE_AI_URL). */
export const APK_DOWNLOAD_URL =
  (import.meta.env.VITE_APK_DOWNLOAD_URL as string | undefined) ?? null;
