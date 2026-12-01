import { invoke } from "@tauri-apps/api/core";
import { createSyncClient } from "baresync/tauri";
import { createSignal } from "solid-js";
import { eden } from "~/lib/api/eden";
import { runStartupSync, setSyncClient } from "~/lib/api/sync";
import { getJoinedStaff, getSyncCredential } from "~/lib/auth/device";
import {
  currentOutletId,
  setOutletContext,
  setScope,
} from "~/lib/auth/session";
import { fleetTelemetryHeaders, noteStartupGate } from "~/lib/fleet";
import { createLogger } from "~/lib/utils";

const startupLogger = createLogger({
  domain: "AUTH",
  module: "startup",
});

const FLAG_PREFIX = "sakti:startup:done:";
const BLOCKING_ATTEMPTS = 2;
const RETRY_DELAY_MS = 800;

/**
 * True while a first-run handshake is in flight — the auth provider gates
 * rendering on this so home never renders without the outlet's wallets.
 * Stays true (nothing to gate) for background runs.
 */
const [startupReady, setStartupReady] = createSignal(true);

const hasCompletedStartup = (outletId: string): boolean =>
  localStorage.getItem(FLAG_PREFIX + outletId) === "1";

const markCompleted = (outletId: string): void => {
  localStorage.setItem(FLAG_PREFIX + outletId, "1");
};

async function callStartup(outletId: string): Promise<void> {
  const result = await eden.api.v1.startup.post({ outletId });
  const data = result.data;
  if (result.error || !data || "error" in data) {
    throw new Error(`startup handshake failed for ${outletId}`);
  }
  // Fleet rollout gate: the server may demand a minimum app version.
  await noteStartupGate(data.minAppVersion ?? null, data.deadline ?? null);
}

/**
 * Handshake + immediate sync: the handshake may create rows server-side
 * (default wallets) — pull them down now instead of waiting for the poll
 * interval, so home renders with real data.
 */
async function handshake(outletId: string): Promise<void> {
  await callStartup(outletId);
  await runStartupSync();
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Blocking first-run handshake: one retry, then proceed degraded (the
 * server's stateless steps self-heal on the next successful call).
 */
async function runBlocking(outletId: string): Promise<void> {
  setStartupReady(false);
  try {
    for (let attempt = 1; attempt <= BLOCKING_ATTEMPTS; attempt++) {
      try {
        await handshake(outletId);
        markCompleted(outletId);
        startupLogger.info("startup_completed", {
          blocking: true,
          outlet_id: outletId,
        });
        return;
      } catch (error) {
        startupLogger.warn("startup_attempt_failed", {
          attempt,
          outlet_id: outletId,
          reason: error instanceof Error ? error.message : String(error),
        });
        if (attempt < BLOCKING_ATTEMPTS) {
          await sleep(RETRY_DELAY_MS);
        }
      }
    }
    startupLogger.warn("startup_degraded", { outlet_id: outletId });
  } finally {
    setStartupReady(true);
  }
}

/** Subsequent runs: fire-and-forget — the endpoint is idempotent. */
function runInBackground(outletId: string): void {
  handshake(outletId)
    .then(() => {
      markCompleted(outletId);
      startupLogger.info("startup_completed", {
        background: true,
        outlet_id: outletId,
      });
    })
    .catch((error: unknown) => {
      startupLogger.warn("startup_background_failed", {
        outlet_id: outletId,
        reason: error instanceof Error ? error.message : String(error),
      });
    });
}

/**
 * Resolve the device's outlet/register context from the server: the staff
 * row's outlet, else the merchant's first outlet — or an explicit switcher
 * target (validated against the device's merchant, register auto-bound).
 * Tablets that went through setup already have context — this also repairs
 * them if it ever goes missing.
 */
async function applyDeviceContext(
  targetOutletId?: string
): Promise<string | null> {
  const credential = await getSyncCredential();
  if (credential?.kind !== "device") {
    return null;
  }
  try {
    const result = await eden.api.v1.devices.context.post(
      targetOutletId ? { outletId: targetOutletId } : {}
    );
    if (result.error) {
      throw new Error(String(result.error));
    }
    const data = result.data;
    if (!(data?.outlet && data.register)) {
      throw new Error("context response incomplete");
    }
    setOutletContext(
      data.outlet.id,
      data.outlet.merchantId,
      data.register.id,
      data.outlet.timezone
    );
    startupLogger.info("outlet_context_applied", {
      outlet_id: data.outlet.id,
      register_id: data.register.id,
    });
    return data.outlet.id;
  } catch (error) {
    startupLogger.warn("outlet_context_apply_failed", {
      outlet_id: targetOutletId,
      reason: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

async function repairOutletContext(): Promise<string | null> {
  return await applyDeviceContext();
}

/**
 * Provision the device's sync pipeline from nothing — the fresh-join state:
 * scope set, sync client created imperatively (the provider's createEffect
 * only fires on scope CHANGES, and a fresh device has none), device-token
 * auth headers attached, outlet context resolved server-side, and a blocking
 * baseline sync that pulls the whole merchant scope down.
 *
 * After this resolves, the just-joined staff row — PIN hash included — is
 * in the local DB, so local PIN verification works. This is the missing
 * first step the join flow always needed.
 */
export async function provisionDeviceScope(): Promise<void> {
  const merchantId = getJoinedStaff()?.merchantId;
  if (!merchantId) {
    throw new Error("No joined-staff context to provision from");
  }

  setScope(merchantId);
  const syncClient = createSyncClient({ invoke, scopeId: merchantId });
  setSyncClient(syncClient);
  // Telemetry headers ALWAYS — a credential-less device must stay
  // visible in the fleet view (F6), it just can't authenticate.
  const telemetry = await fleetTelemetryHeaders();
  const credential = await getSyncCredential();
  await syncClient.setHeaders({
    ...(credential ? { Authorization: `Bearer ${credential.token}` } : {}),
    ...telemetry,
  });

  const outletId = await repairOutletContext();
  if (!outletId) {
    throw new Error("Gagal menyiapkan data toko — coba lagi");
  }

  // Baseline pull: a fresh device has no cursor, so sync_now resolves to
  // full_resync and the staff row (created server-side seconds ago) lands
  // locally. Blocking — the login right after depends on it.
  await runStartupSync();
  startupLogger.info("device_scope_provisioned", {
    merchant_id: merchantId,
    outlet_id: outletId,
  });
}

/** Owner/supervisor outlet switch: rebind context, then run the new
 * outlet's blocking handshake before home re-renders on it. */
export async function switchOutletContext(
  targetOutletId: string
): Promise<void> {
  const resolved = await applyDeviceContext(targetOutletId);
  if (!resolved) {
    throw new Error("Gagal mengganti outlet");
  }
  startupLogger.info("outlet_switched", { outlet_id: resolved });
  await ensureStartup();
}

/**
 * Ensure the outlet's server-side invariants via the startup handshake.
 * Called once per session+outlet (not per navigation): the device's first
 * run for the outlet blocks (gated via `startupReady`), every later run
 * goes to the background.
 */
export async function ensureStartup(): Promise<void> {
  let outletId = currentOutletId();
  if (!outletId) {
    outletId = await repairOutletContext();
  }
  if (!outletId) {
    return;
  }
  if (hasCompletedStartup(outletId)) {
    runInBackground(outletId);
    return;
  }
  await runBlocking(outletId);
}

export const isStartupReady = (): boolean => startupReady();

export { hasCompletedStartup, markCompleted as markStartupComplete };
