import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createResource, createSignal, Show } from "solid-js";

const urlCache = new Map<string, string>();

/**
 * The Tauri asset protocol sets NO Cache-Control (verified in
 * tauri/src/protocol/asset.rs): every <img> mount with an asset.localhost
 * src re-runs the Rust handler — a fresh IPC + disk read + decode. So we
 * build our own cache: fetch the protocol URL ONCE, keep the bytes as a
 * blob, and hand out its object URL forever. New <img> elements mounting
 * with the same blob URL read from webview memory — no IPC, no disk.
 * Blob URLs are never revoked (thumbnail set is small, a few MB); a
 * webview document reload naturally resets the map and refetches once.
 */
const inflightResolves = new Map<string, Promise<string | undefined>>();

async function toBlobUrl(protocolUrl: string): Promise<string | undefined> {
  try {
    const res = await fetch(protocolUrl);
    if (!res.ok) {
      return protocolUrl;
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } catch {
    // Blob fetch unavailable (tests / odd webview) — the protocol URL
    // still works, just without our caching layer.
    return protocolUrl;
  }
}

/**
 * Bumped every time the image-pipeline plugin stores a new asset file
 * (hydration pass) — components watching an asset re-resolve without a
 * remount. Listener starts lazily; resolves to nothing outside Tauri.
 */
const [storedVersion, bumpStoredVersion] = createSignal(0);

let storedListenerStarted = false;

function startStoredListener(): void {
  if (storedListenerStarted) {
    return;
  }
  storedListenerStarted = true;
  listen<{ assetId: string }>("image_pipeline://asset_stored", () => {
    bumpStoredVersion((v) => v + 1);
  }).catch(() => {
    // Not inside Tauri (tests/browser) — reactivity is unavailable there.
    storedListenerStarted = false;
  });
}

export function cachedAssetUrl(assetId: string | null): string | undefined {
  if (!assetId) {
    return;
  }
  return urlCache.get(assetId);
}

export async function resolveImageUrl(
  assetId: string | null
): Promise<{ assetId: string; url: string } | null> {
  if (!assetId) {
    return null;
  }
  const url = await resolveAssetUrl(assetId);
  return url ? { assetId, url } : null;
}

/** Warm the URL cache for assets about to scroll into view — the
    virtualized grid pre-resolves overscan rows so thumbnails never pop. */
export async function resolveAssetUrl(
  assetId: string
): Promise<string | undefined> {
  const cached = urlCache.get(assetId);
  if (cached) {
    return cached;
  }
  const inflight = inflightResolves.get(assetId);
  if (inflight) {
    return inflight;
  }
  const task = (async (): Promise<string | undefined> => {
    try {
      const res = await invoke<{ localPath: string } | null>(
        "plugin:image-pipeline|get_asset_path",
        { assetId }
      );
      if (res) {
        const url = await toBlobUrl(convertFileSrc(res.localPath));
        if (url) {
          urlCache.set(assetId, url);
          return url;
        }
      }
    } catch {
      return;
    } finally {
      inflightResolves.delete(assetId);
    }
    return;
  })();
  inflightResolves.set(assetId, task);
  return task;
}

/** Product thumbnail: resolves the asset's cached local URL, falls back to an initial tile. */
export function ProductThumb(props: {
  assetId: string | null;
  name: string;
  size?: "sm" | "lg";
}) {
  startStoredListener();
  // Source tracks the stored-version: when hydration stores THIS asset's
  // file, the resource re-runs and the thumbnail pops in live.
  const [url] = createResource(
    () => [props.assetId, storedVersion()] as const,
    ([id]) => (id ? resolveAssetUrl(id) : Promise.resolve(null))
  );

  return (
    <Show
      fallback={
        <div
          aria-hidden
          class="grid h-full w-full select-none place-items-center bg-primary/5 font-bold text-primary/40"
          role="presentation"
        >
          {props.name.charAt(0).toUpperCase()}
        </div>
      }
      when={url()}
    >
      {/* NO loading="lazy": inside a virtualized list the row mounts
          right before visibility — lazy would double-delay the image.
          async decode keeps the fling off the main thread. */}
      <img
        alt={props.name}
        class="h-full w-full object-cover"
        decoding="async"
        src={url()!}
      />
    </Show>
  );
}
