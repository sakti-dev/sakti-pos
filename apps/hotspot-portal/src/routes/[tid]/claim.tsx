import type { ChildAccount } from "@repo/voucher-core";
import { Title } from "@solidjs/meta";
import type { RouteProps } from "@solidjs/router";
import { useNavigate } from "@solidjs/router";
import QRCode from "qrcode";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onSettled,
  Show,
  untrack,
} from "solid-js";

import TraceDebug from "../../components/trace-debug";
import { postSplit } from "../../lib/api";
import { claimFromScannedText } from "../../lib/scan";
import { traceEvent } from "../../lib/trace";
import { minutesPerDevice, voucherFromParams } from "../../lib/voucher";
import { saveVoucherHistoryEntry } from "../../lib/voucher-history";

/* Credential row: a printed ticket per device, crop-marked. */
const CredentialRow = (props: {
  account: ChildAccount;
  routerHost: string;
  primary: boolean;
}) => {
  // biome-ignore lint/suspicious/noUnassignedVariables: assigned via the Solid template ref below
  let canvas: HTMLCanvasElement | undefined;
  const loginUrl = () =>
    `http://${props.routerHost}/login?username=${props.account.username}&password=${props.account.password}`;

  // draw the QR once the canvas exists and the URL is known
  createEffect(
    () => loginUrl(),
    (url) => {
      if (!canvas) {
        return;
      }
      QRCode.toCanvas(canvas, url, {
        color: { dark: "#1f2533", light: "#fdfdfd" },
        margin: 1,
        width: 112,
      }).catch(() => {});
    }
  );

  const [connecting, setConnecting] = createSignal(false);
  const connect = () => {
    traceEvent("connect-click");
    setConnecting(true);
    window.location.href = loginUrl();
  };

  return (
    <article class="crop sheet p-6" style={{ "--o": "14px" }}>
      <p class="label">{props.account.duration} menit</p>
      <div class="mt-3 flex items-start justify-between gap-6">
        <div class="min-w-0">
          <p class="label">Nama akun</p>
          <p class="cred mt-1 truncate text-ink text-lg">
            {props.account.username}
          </p>
          <p class="label mt-3">Kata sandi</p>
          <p class="cred mt-1 truncate text-ink text-lg">
            {props.account.password}
          </p>
        </div>
        <canvas aria-label="QR login WiFi" class="shrink-0" ref={canvas} />
      </div>
      <button
        class={["btn mt-5 w-full", { "btn--primary": props.primary }]}
        disabled={connecting()}
        onClick={connect}
        type="button"
      >
        {connecting() ? "Menghubungkan…" : "Sambungkan perangkat ini"}
      </button>
    </article>
  );
};

type Stage = "ready" | "submitting" | "result" | "failed";

export interface ClaimViewProps {
  /** already-validated claim params (p + sig) — null means nothing to claim */
  params: { p: string; sig: string } | null;
  /** tenant slug the voucher must belong to */
  tid: string;
}

/**
 * The whole claim flow, decoupled from WHERE the params came from: the
 * CF-hosted claim page parses them out of its own URL (ClaimPage below);
 * the router-hosted /login entry gets them out of window.HOTSPOT.linkOrig.
 */
export function ClaimView(props: ClaimViewProps) {
  const navigate = useNavigate();
  const tid = props.tid;

  const voucher = createMemo(() =>
    voucherFromParams(props.params, Math.floor(Date.now() / 1000))
  );

  // tenant mismatch: scanned() already rejects a different slug, but the
  // payload's own tid must also match the router slug
  const tenantMismatch = createMemo(() => {
    const parsed = voucher();
    if (!("payload" in parsed && parsed.payload)) {
      return false;
    }
    return parsed.payload.tid !== tid;
  });

  const initialStage = (): Stage => {
    const parsed = voucher();
    if (!("payload" in parsed && parsed.payload)) {
      return "failed";
    }
    if (parsed.expired) {
      return "failed";
    }
    if (parsed.payload.tid !== tid) {
      return "failed";
    }
    return "ready";
  };

  // one-time init from the URL — read untracked (solid strict-read diagnostic)
  onSettled(() => {
    traceEvent("claim-load", { href: window.location.href });
  });
  const [stage, setStage] = createSignal<Stage>(untrack(initialStage));
  const [splitCount, setSplitCount] = createSignal(1);
  const [result, setResult] = createSignal<{
    accounts: ChildAccount[];
    routerHost: string;
  } | null>(null);

  const payload = createMemo(() => {
    const parsed = voucher();
    return "payload" in parsed && parsed.payload ? parsed.payload : undefined;
  });
  const failureCopy = createMemo(() => {
    const parsed = voucher();
    if (tenantMismatch()) {
      return "Voucher ini bukan dari warung ini";
    }
    return "error" in parsed ? parsed.error : "";
  });

  const perDevice = createMemo(() => {
    const p = payload();
    return p ? minutesPerDevice(p.dur, splitCount()) : 0;
  });

  const [alreadyClaimed, setAlreadyClaimed] = createSignal(false);
  const [retryable, setRetryable] = createSignal(false);
  const [failureText, setFailureText] = createSignal("");

  const submit = async () => {
    const parsed = voucher();
    if (
      !(
        "params" in parsed &&
        parsed.params &&
        "payload" in parsed &&
        parsed.payload
      )
    ) {
      return;
    }
    const { params, payload: claimed } = parsed;
    traceEvent("create-click");
    setStage("submitting");
    const outcome = await postSplit(fetch, {
      p: params.p,
      sig: params.sig,
      splitCount: splitCount(),
    });
    traceEvent("split-done", {
      clientMs: outcome.clientMs,
      status: outcome.ok ? 200 : outcome.status,
    });
    if (outcome.ok) {
      setAlreadyClaimed(outcome.alreadyClaimed);
      saveVoucherHistoryEntry({
        accounts: outcome.accounts,
        expiresAt: claimed.exp * 1000,
        p: params.p,
        routerHost: outcome.routerHost,
        savedAt: Date.now(),
        sig: params.sig,
        tid,
        tx: claimed.tx,
      });
      setResult({ accounts: outcome.accounts, routerHost: outcome.routerHost });
      setStage("result");
    } else {
      setStage("failed");
      setRetryable(outcome.status === 502);
      setFailureText(outcome.error);
    }
  };

  const retry = () => {
    setFailureText("");
    setRetryable(false);
    setStage(payload() ? "ready" : "failed");
  };

  const backHome = () => navigate(`/${tid}`);

  const failReason = createMemo(() => failureText() || failureCopy());

  return (
    <div>
      <Title>{stage() === "result" ? "WiFi siap" : "Klaim voucher"}</Title>
      <header
        class="proof border-b pt-8 pb-6"
        style={{ "border-color": "var(--color-rule)" }}
      >
        <p class="label">Klaim voucher WiFi</p>
        <h1 class="mt-2 text-3xl">{tid.replaceAll("-", " ")}</h1>
      </header>

      <Show when={stage() === "ready" || stage() === "submitting"}>
        <section class="crop mt-10" style={{ "--o": "16px" }}>
          <h2 class="text-2xl">Bagi berapa perangkat?</h2>
          <Show when={payload()}>
            {(p) => (
              <p class="mt-3 max-w-prose text-[1rem] text-ink-2">
                Voucher ini berisi {p().dur} menit WiFi, bisa dibagi sampai{" "}
                {p().max_s} perangkat.
              </p>
            )}
          </Show>
        </section>

        <div class="sheet mt-8 p-6">
          <label class="label" for="split-slider">
            Jumlah perangkat
          </label>
          <div class="mt-2 flex items-baseline gap-4">
            <span class="cred font-display text-4xl text-ink">
              {splitCount()}
            </span>
            <span class="cred text-[0.95rem] text-muted">
              {perDevice()} menit per perangkat
            </span>
          </div>
          <input
            class="mt-4 w-full accent-[var(--color-accent)]"
            disabled={stage() === "submitting"}
            id="split-slider"
            max={payload()?.max_s ?? 1}
            min="1"
            onInput={(event) =>
              setSplitCount(event.currentTarget.valueAsNumber)
            }
            type="range"
            value={splitCount()}
          />
        </div>

        <div class="mt-8 flex flex-col gap-3">
          <button
            class="btn btn--primary w-full"
            disabled={stage() === "submitting"}
            onClick={() => {
              submit();
            }}
            type="button"
          >
            {stage() === "submitting"
              ? "Membuat akun…"
              : `Buat ${splitCount()} akun WiFi`}
          </button>
          <button class="btn w-full" onClick={backHome} type="button">
            Batal
          </button>
        </div>
      </Show>

      <Show when={stage() === "result" && result()}>
        {(res) => (
          <section class="mt-10">
            <h2 class="text-2xl">WiFi siap</h2>
            <Show
              fallback={
                <p class="mt-3 max-w-prose text-[1rem] text-ink-2">
                  Sambungkan tiap perangkat ke jaringan warung, lalu pakai akun
                  di bawah ini.
                </p>
              }
              when={alreadyClaimed()}
            >
              <p class="mt-3 max-w-prose text-[1rem] text-ink-2" role="status">
                Voucher ini sudah pernah dipakai — ini akun kamu, bisa langsung
                disambungkan lagi.
              </p>
            </Show>
            <div class="mt-8 flex flex-col gap-10">
              <For each={res().accounts}>
                {(account, index) => (
                  <CredentialRow
                    account={account}
                    primary={index() === 0}
                    routerHost={res().routerHost}
                  />
                )}
              </For>
            </div>
          </section>
        )}
      </Show>

      <Show when={stage() === "failed"}>
        <section class="crop mt-10" style={{ "--o": "16px" }}>
          <h2 class="text-2xl">Voucher tidak bisa dibuka</h2>
          <p class="mt-3 max-w-prose text-[1rem] text-ink-2" role="alert">
            {failReason()}
          </p>
          <p class="label mt-3 break-all">
            debug: {window.location.href.slice(0, 140) || "(kosong)"}
          </p>
        </section>
        <div class="mt-8 flex flex-col gap-3">
          <Show when={retryable()}>
            <button
              class="btn btn--primary w-full"
              onClick={retry}
              type="button"
            >
              Coba lagi
            </button>
          </Show>
          <button class="btn w-full" onClick={backHome} type="button">
            Kembali
          </button>
        </div>
      </Show>
      <TraceDebug />
    </div>
  );
}

/**
 * CF-hosted route: /:tid/claim. The scanned/voucher URL must be this origin,
 * this tenant, and carry p + sig — validated here, then handed to ClaimView.
 */
export default function ClaimPage(props: RouteProps<"/:tid/claim">) {
  const tid = props.params.tid;
  const scanned = claimFromScannedText(
    window.location.href,
    tid,
    window.location.origin
  );
  const params = "p" in scanned ? { p: scanned.p, sig: scanned.sig } : null;
  return <ClaimView params={params} tid={tid} />;
}
