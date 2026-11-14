import { Title } from "@solidjs/meta";
import type { RouteDefinition, RouteProps } from "@solidjs/router";
import { useLocation } from "@solidjs/router";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onSettled,
  Show,
} from "solid-js";

import TraceDebug from "../../components/trace-debug";
import { getTenantConfig } from "../../lib/api";
import {
  openRearCamera,
  scanImageFile,
  scanVideoFrame,
} from "../../lib/camera";
import { claimFromScannedText } from "../../lib/scan";
import { traceEvent } from "../../lib/trace";
import {
  isVoucherExpired,
  loadVoucherHistory,
} from "../../lib/voucher-history";

// Start the tenant fetch as soon as navigation begins.
export const route = {
  preload: ({ params }) => {
    if (params.tid) {
      getTenantConfig(fetch, params.tid).catch(() => null);
    }
  },
} satisfies RouteDefinition;

type ScanStage = "idle" | "camera" | "working" | "failed";

export default function Landing(props: RouteProps<"/:tid">) {
  const location = useLocation();
  const tid = () => props.params.tid;

  // Direct URL entry (camera apps that DO open QR links) converges on the claim page.
  // Full-page navigation on purpose: SPA navigate() proved to drop the query
  // string in captive/webview environments.
  createEffect(
    () => ({ p: location.query.p, sig: location.query.sig }),
    (query) => {
      if (typeof query.p === "string" && typeof query.sig === "string") {
        window.location.replace(
          `/${tid()}/claim?p=${query.p}&sig=${query.sig}`
        );
      }
    }
  );

  const tenant = createMemo(() => getTenantConfig(fetch, tid()));

  // biome-ignore lint/suspicious/noUnassignedVariables: assigned via the Solid template ref below
  let videoRef: HTMLVideoElement | undefined;
  // biome-ignore lint/suspicious/noUnassignedVariables: assigned via the Solid template ref below
  let frameCanvas: HTMLCanvasElement | undefined;
  let stopStream: (() => void) | null = null;
  let rafId = 0;

  onSettled(() => {
    traceEvent("landing-load", { href: window.location.href });
    if (window.location.search.includes("connected=1")) {
      traceEvent("connected-back");
    }
    return () => {
      cancelAnimationFrame(rafId);
      stopStream?.();
    };
  });
  const [stage, setStage] = createSignal<ScanStage>("idle");
  const [notice, setNotice] = createSignal("");
  const history = loadVoucherHistory();

  // stop the camera whenever this screen goes away
  onSettled(() => () => {
    cancelAnimationFrame(rafId);
    stopStream?.();
  });

  const handleDecoded = (text: string | null) => {
    if (!text) {
      return false;
    }
    traceEvent("decoded", { chars: text.length });
    const result = claimFromScannedText(text, tid(), window.location.origin);
    if ("error" in result) {
      setStage("failed");
      traceEvent("decode-error", { error: result.error });
      setNotice(
        `${result.error} | decode ${text.length} char: ${text.slice(0, 60)}`
      );
      return true;
    }
    setStage("idle");
    traceEvent("nav-claim");
    window.location.replace(`/${tid()}/claim?p=${result.p}&sig=${result.sig}`);
    return true;
  };

  const startCamera = async () => {
    traceEvent("camera-start");
    setNotice("");
    setStage("camera");
    try {
      if (!(videoRef && frameCanvas)) {
        return;
      }
      stopStream = await openRearCamera(videoRef);
      const loop = () => {
        if (!(videoRef && frameCanvas)) {
          return;
        }
        const found = scanVideoFrame(videoRef, frameCanvas);
        if (found && handleDecoded(found)) {
          return;
        }
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    } catch {
      setStage("failed");
      setNotice(
        "Kamera tidak bisa dibuka. Coba pilih foto struk dari galeri, atau buka Chrome dan ketik alamat warung ini."
      );
    }
  };

  const stopCamera = () => {
    cancelAnimationFrame(rafId);
    stopStream?.();
    stopStream = null;
    setStage("idle");
  };

  const onGalleryPick = async (
    event: Event & { currentTarget: HTMLInputElement }
  ) => {
    traceEvent("gallery-pick");
    const file = event.currentTarget.files?.[0];
    if (!file) {
      return;
    }
    setNotice("");
    setStage("working");
    try {
      const text = await scanImageFile(file);
      if (!handleDecoded(text)) {
        setStage("failed");
        setNotice(
          "QR code tidak ditemukan di foto itu. Coba foto yang lebih dekat."
        );
      }
    } catch {
      setStage("failed");
      setNotice("Foto tidak bisa dibaca.");
    }
  };

  const wordmark = createMemo(() => tenant()?.name ?? tid());

  return (
    <div>
      <Title>{`${wordmark()} — WiFi`}</Title>
      <header
        class="proof border-b pt-8 pb-6"
        style={{ "border-color": "var(--color-rule)" }}
      >
        <p class="label">Hotspot WiFi</p>
        <h1 class="mt-2 text-3xl">{wordmark()}</h1>
      </header>

      <Show when={history.length > 0}>
        <section aria-label="Voucher saya" class="mt-10">
          <h2 class="text-2xl">Voucher saya</h2>
          <p class="mt-3 max-w-prose text-[1rem] text-ink-2">
            Voucher yang pernah kamu klaim di perangkat ini.
          </p>
          <div class="mt-6 flex flex-col gap-3">
            <For each={history}>
              {(entry) => (
                <div
                  class="sheet flex items-center justify-between gap-4 p-4"
                  style={{ "border-color": "var(--color-rule)" }}
                >
                  <div class="min-w-0">
                    <p class="cred truncate text-[0.95rem]">{entry.tx}</p>
                    <p class="label mt-1">
                      {isVoucherExpired(entry)
                        ? "expired"
                        : `aktif sdt ${new Date(entry.expiresAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}`}
                    </p>
                  </div>
                  <Show
                    fallback={<span class="label">expired</span>}
                    when={!isVoucherExpired(entry)}
                  >
                    <button
                      class="btn btn--primary"
                      onClick={() => {
                        window.location.replace(
                          `/${tid()}/claim?p=${entry.p}&sig=${entry.sig}`
                        );
                      }}
                      type="button"
                    >
                      Login lagi
                    </button>
                  </Show>
                </div>
              )}
            </For>
          </div>
        </section>
      </Show>

      <section class="crop mt-10" style={{ "--o": "16px" }}>
        <h2 class="text-2xl">Scan struk, buka WiFi</h2>
        <p class="mt-3 max-w-prose text-[1rem] text-ink-2">
          Arahkan kamera ke QR code di struk belanja kamu.
        </p>
      </section>

      <div class="mt-8 flex flex-col gap-3">
        <button
          class="btn btn--primary w-full"
          disabled={stage() === "camera"}
          onClick={() => {
            startCamera();
          }}
          type="button"
        >
          {stage() === "camera" ? "Membuka kamera…" : "Buka kamera"}
        </button>
        <label class="btn w-full cursor-pointer">
          Pilih dari galeri
          <input
            accept="image/*"
            class="hidden"
            onChange={(event) => {
              onGalleryPick(event);
            }}
            type="file"
          />
        </label>
        <button
          class="btn w-full"
          hidden={stage() !== "camera"}
          onClick={stopCamera}
          type="button"
        >
          Berhenti scan
        </button>
      </div>

      <div class="mt-6" hidden={stage() !== "camera"}>
        <video
          aria-label="Pratinjau kamera"
          class="crop sheet w-full"
          muted
          playsinline
          ref={videoRef}
        />
        <canvas class="hidden" ref={frameCanvas} />
        <p class="label mt-3">Cari QR code di struk…</p>
      </div>

      <p class="mt-6 text-[0.95rem]" hidden={notice() === ""} role="status">
        {notice()}
      </p>
      <TraceDebug />
    </div>
  );
}
