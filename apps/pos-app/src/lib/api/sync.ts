import { invoke } from "@tauri-apps/api/core";
import { fetch as httpFetch } from "@tauri-apps/plugin-http";
import type { SyncClient } from "baresync/tauri";
import { eq } from "drizzle-orm";
import { createSignal } from "solid-js";
import { db, TABLE } from "~/db/index";
import { API_URL } from "~/lib/api/eden";
import { recoverAssets } from "~/lib/assets/recovery";
import { uploadPendingAssets } from "~/lib/assets/upload";
import { getSyncCredential } from "~/lib/auth/device";
import { currentMerchantId, currentOutletId } from "~/lib/auth/session";
import { createLogger, describeError } from "~/lib/utils";

// --- Sync client singleton ---

let currentClient: SyncClient | null = null;

export function getSyncClient(): SyncClient {
  if (!currentClient) {
    throw new Error(
      "Sync client not initialized. Ensure SyncClientProvider is mounted."
    );
  }
  return currentClient;
}

export function setSyncClient(client: SyncClient | null) {
  currentClient = client;
}

// --- Sync status signals ---

export type SyncStatus = "idle" | "syncing" | "error" | "offline";

const [syncStatus, setSyncStatus] = createSignal<SyncStatus>("idle");
const [lastAssetQueueCount, setLastAssetQueueCount] = createSignal(0);
const syncLogger = createLogger({
  domain: "SYNC",
  module: "sync",
});

export { lastAssetQueueCount, setSyncStatus, syncStatus };

interface SyncNowResult {
  mode: string;
  pull: { rows_received: number; server_time: string } | null;
  purged: number;
  push: {
    rejected_tables?: string[];
    server_time: string;
    server_wins_count: number;
    tables_synced: string[];
  } | null;
}

export function formatSyncSuccessMessage(result: SyncNowResult): string {
  if (result.mode === "NoOp") {
    return "Data sudah terbaru";
  }

  if (result.mode === "PullOnly") {
    const rows = result.pull?.rows_received ?? 0;
    return `Sinkronisasi berhasil (${rows} diterima)`;
  }

  const sentTables = result.push?.tables_synced.length ?? 0;
  if (result.mode === "PushOnly") {
    return `Sinkronisasi berhasil (${sentTables} tabel dikirim)`;
  }

  const rows = result.pull?.rows_received ?? 0;
  return `Sinkronisasi berhasil (${rows} diterima, ${sentTables} tabel dikirim, ${result.purged} dibersihkan)`;
}

// --- Asset pipeline ---
// `uploadPendingAssets` is imported from `~/lib/assets/upload`.
// `recoverAssets` is imported from `~/lib/assets/recovery`.

/** Download `ready` assets that lack a local cache file (uploaded by
    another device) and store them in the image-pipeline cache.
    `HYDRATE_MAX_PER_PASS` spreads large backlogs across sync passes. */
const HYDRATE_MAX_PER_PASS = 40;

async function hydrateMissingAssets(): Promise<number> {
  const credential = await getSyncCredential();
  if (!credential) {
    syncLogger.warn("asset_hydrate_skipped_no_credential");
    return 0;
  }
  const rows = await db
    .select({ id: TABLE.assets.id, contentHash: TABLE.assets.contentHash })
    .from(TABLE.assets)
    .where(eq(TABLE.assets.status, "ready"));

  let hydrated = 0;
  let missing = 0;
  for (const row of rows) {
    // Per-pass cap: a fresh device with hundreds of missing files must not
    // stall one sync pass for minutes — the rest hydrate on later passes.
    if (hydrated >= HYDRATE_MAX_PER_PASS) {
      break;
    }
    try {
      const local = await invoke<{ localPath: string } | null>(
        "plugin:image-pipeline|get_asset_path",
        { assetId: row.id }
      );
      if (local) {
        continue;
      }
      missing++;
      const presignRes = await httpFetch(
        `${API_URL}/api/v1/assets/presign-download`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${credential.token}`,
          },
          body: JSON.stringify({ assetId: row.id }),
        }
      );
      if (!presignRes.ok) {
        syncLogger.warn("asset_hydrate_presign_failed", {
          assetId: row.id,
          status: presignRes.status,
        });
        continue;
      }
      const { downloadUrl } = (await presignRes.json()) as {
        downloadUrl?: string;
      };
      if (!downloadUrl) {
        syncLogger.warn("asset_hydrate_no_download_url", {
          assetId: row.id,
        });
        continue;
      }
      const binRes = await httpFetch(downloadUrl);
      if (!binRes.ok) {
        syncLogger.warn("asset_hydrate_download_failed", {
          assetId: row.id,
          status: binRes.status,
        });
        continue;
      }
      const bytes = new Uint8Array(await binRes.arrayBuffer());
      await invoke("plugin:image-pipeline|store_asset", {
        assetId: row.id,
        bytes,
        contentHash: row.contentHash ?? null,
      });
      hydrated++;
    } catch (error) {
      syncLogger.warn("asset_hydrate_item_failed", {
        error: String(error),
        assetId: row.id,
      });
    }
  }
  syncLogger.info("asset_hydrate_scan", {
    ready_rows: rows.length,
    missing_files: missing,
    hydrated,
  });
  return hydrated;
}

async function uploadPendingProductImages(
  merchantId: string,
  sessionToken: string
): Promise<void> {
  try {
    const queuedCount = await uploadPendingAssets(merchantId, sessionToken);
    setLastAssetQueueCount(queuedCount);
    syncLogger.info("asset_upload_queue_finished", {
      merchantId,
      uploadedCount: queuedCount,
    });
  } catch (error) {
    setLastAssetQueueCount(0);
    syncLogger.error("asset_upload_queue_failed", error, { merchantId });
  }
}

function hydrateProductImagesInBackground(
  merchantId: string,
  sessionToken: string
): void {
  drainAssetHydrationRequests(merchantId, sessionToken).catch(() => {});
}

async function drainAssetHydrationRequests(
  merchantId: string,
  _sessionToken: string
): Promise<void> {
  try {
    syncLogger.info("asset_hydration_started", { merchantId });
    const hydratedCount = await hydrateMissingAssets();
    syncLogger.info("asset_hydration_finished", {
      hydratedCount,
      merchantId,
    });
  } catch (hydrateError) {
    syncLogger.error("asset_hydration_failed", hydrateError, {
      merchantId,
    });
  }
}

// --- Orchestration ---

export async function syncNow(): Promise<SyncNowResult> {
  const outletId = currentOutletId();
  if (!outletId) {
    return {
      mode: "NoOp",
      pull: { rows_received: 0, server_time: "" },
      purged: 0,
      push: { server_time: "", server_wins_count: 0, tables_synced: [] },
    };
  }

  const credential = await getSyncCredential();
  if (!credential) {
    throw new Error("Sesi tidak ditemukan. Silakan login ulang.");
  }

  setSyncStatus("syncing");
  try {
    // 1. Core sync: push dirty rows, pull server changes
    const client = getSyncClient();
    await client.setHeaders({ Authorization: `Bearer ${credential.token}` });
    const raw = (await client.syncNow()) as SyncNowResult | null;

    if (!raw || raw.mode === "NoOp") {
      setSyncStatus("idle");
      return {
        mode: "NoOp",
        pull: { rows_received: 0, server_time: "" },
        purged: 0,
        push: { server_time: "", server_wins_count: 0, tables_synced: [] },
      };
    }

    const result = raw as SyncNowResult;

    syncLogger.info("result", {
      mode: result.mode,
      pullRows: result.pull?.rows_received,
      pullServerTime: result.pull?.server_time,
      purged: result.purged,
      pushServerTime: result.push?.server_time,
      serverWins: result.push?.server_wins_count,
      tablesSynced: result.push?.tables_synced,
    });

    // 2. Upload compressed assets to object storage. Any sync credential
    // works for presigning (device tokens included) — device-token-only
    // devices are the NORM, not an edge case.
    const merchantId = currentMerchantId();
    if (merchantId) {
      await uploadPendingProductImages(merchantId, credential.token);
    }

    // 3. Hydrate missing assets in the background
    if (merchantId) {
      hydrateProductImagesInBackground(merchantId, credential.token);
    }
    setSyncStatus("idle");
    return result;
  } catch (err) {
    const message = describeError(err);
    syncLogger.error("failed", err, { apiUrl: API_URL, outletId });

    if (
      message.includes("401") ||
      message.includes("403") ||
      message.includes("auth")
    ) {
      setSyncStatus("error");
    } else {
      setSyncStatus("offline");
    }

    throw new Error(`Gagal menyinkronkan: ${message}`);
  }
}

export async function runStartupSync(): Promise<void> {
  const outletId = currentOutletId();
  if (!outletId) {
    return;
  }

  const credential = await getSyncCredential();
  if (!credential) {
    return;
  }

  setSyncStatus("syncing");
  try {
    await syncNow();
    setSyncStatus("idle");
  } catch {
    if (syncStatus() !== "error") {
      setSyncStatus("offline");
    }
  }

  recoverAssets().catch(() => {});
}
