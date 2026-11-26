import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createResource, createSignal, Show } from "solid-js";

const urlCache = new Map<string, string>();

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
  listen<{ assetId: string }>(
    "image_pipeline://asset_stored",
    () => {
      bumpStoredVersion((v) => v + 1);
    }
  ).catch(() => {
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

async function resolveAssetUrl(assetId: string): Promise<string | undefined> {
  const cached = urlCache.get(assetId);
  if (cached) {
    return cached;
  }
  try {
    const res = await invoke<{ localPath: string } | null>(
      "plugin:image-pipeline|get_asset_path",
      { assetId }
    );
    if (res) {
      const url = convertFileSrc(res.localPath);
      urlCache.set(assetId, url);
      return url;
    }
  } catch {
    return;
  }
  return;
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
      <img
        alt={props.name}
        class="h-full w-full object-cover"
        loading="lazy"
        src={url()!}
      />
    </Show>
  );
}
