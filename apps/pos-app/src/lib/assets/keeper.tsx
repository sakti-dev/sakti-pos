import { createMemo, createResource, For, Show } from "solid-js";

import { getProducts } from "~/db/catalog";
import { currentUser } from "~/lib/auth/session";
import { resolveAssetUrl } from "./resolve";

/**
 * Keeper layer — the DECODE cache that complements the blob cache.
 *
 * Blob cache kills the FETCH cost (IPC + disk per <img> mount — the asset
 * protocol has no Cache-Control). The remaining cost is DECODE: the
 * webview drops a decoded bitmap when its <img> unmounts, so re-entering
 * a row/section re-decodes from RAM (fast, but visible as pop-in).
 *
 * This layer mounts one hidden <img> per product thumbnail ONCE per
 * session, at the authenticated root — never unmounted. The webview keeps
 * their decoded bitmaps alive, and grid thumbnails sharing the same blob
 * URL paint instantly on every later mount.
 *
 * Hidden-but-laid-out (offscreen), NOT display:none — display:none content
 * is never decoded, so the keeper would be useless.
 *
 * Warms the product set present at login; newly created products warm
 * through the grid's own pre-resolve effect as usual.
 */
const KEEPER_CAP = 200;

function KeeperImg(props: { assetId: string; name: string }) {
  const [url] = createResource(
    () => props.assetId,
    (id) => resolveAssetUrl(id)
  );
  return (
    <Show when={url()}>
      <img alt="" decoding="async" src={url()!} />
    </Show>
  );
}

export function AssetKeeperLayer() {
  return (
    <Show when={currentUser()}>
      <AssetKeeperInner />
    </Show>
  );
}

function AssetKeeperInner() {
  const [products] = createResource(() => getProducts());
  const assetIds = createMemo(() => {
    const ids: string[] = [];
    for (const product of products() ?? []) {
      if (product.imageAssetId && ids.length < KEEPER_CAP) {
        ids.push(product.imageAssetId);
      }
    }
    return ids;
  });
  return (
    <div
      aria-hidden="true"
      role="presentation"
      style={{
        height: "1px",
        left: "-9999px",
        overflow: "hidden",
        "pointer-events": "none",
        position: "fixed",
        top: "0",
        width: "1px",
      }}
    >
      <For each={assetIds()}>{(id) => <KeeperImg assetId={id} name="" />}</For>
    </div>
  );
}
