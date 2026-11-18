import { Title } from "@solidjs/meta";
import { Show, createSignal, onSettled } from "solid-js";
import { fetchTenantConfig } from "../lib/tenant-config";
import { hotspotClaimParams, hotspotEnv } from "../lib/hotspot-env";
import { decodePayload } from "../lib/voucher";

import { ClaimView } from "./[tid]/claim";

/**
 * Router-hosted entry (login.html served at /login by RouterOS). The router
 * injects window.HOTSPOT.linkOrig — the URL the guest originally requested,
 * which for the printed QR is http://<router>/login?p=..&sig=.. — so the
 * claim params are parsed from it, falling back to the page query. The
 * voucher payload itself names the tenant, so the URL needs no slug.
 *
 * On the CF-hosted build this route also works (params off the query string),
 * which keeps dev smoke tests possible without a router.
 */
export default function RouterLogin() {
  // one-time init — this page reads each source once, like ClaimPage
  const injection = hotspotEnv();
  const params = hotspotClaimParams(window.location.search);
  const payload = params ? decodePayload(params.p) : null;
  const view = params && payload ? { params, payload } : null;
  // wordmark = nama tenant dari config.json (worker-generated, di router);
  // CF-mode / file hilang → null → fallback ke tid dari voucher payload.
  // Fetch di onSettled (bukan compute scope) — Solid 2 melarang write async
  // di body komponen.
  const [wordmark, setWordmark] = createSignal<string | null>(null);
  if (hotspotEnv()) {
    onSettled(() => {
      void fetchTenantConfig().then((config) => {
        if (config) {
          setWordmark(config.name);
        }
      });
    });
  }

  return (
    <div>
      <Title>WiFi Warung</Title>
      <header
        class="proof border-b pt-8 pb-6"
        style={{ "border-color": "var(--color-rule)" }}
      >
        <p class="label">Voucher WiFi</p>
        <h1 class="mt-2 text-3xl">
          {wordmark() ??
            (payload?.tid ?? "warung").replaceAll("-", " ")}
        </h1>
      </header>

      <Show when={injection?.error}>
        {(error) => (
          <p class="sheet mt-8 p-6 text-ink-2" role="alert">
            {error()}
          </p>
        )}
      </Show>

      <Show
        fallback={
          <section class="crop mt-10" style={{ "--o": "16px" }}>
            <h2 class="text-2xl">Buka tautan dari voucher</h2>
            <p class="mt-3 max-w-prose text-[1rem] text-ink-2">
              Pindai QR di struk belanja, atau buka tautan voucher dari kamera.
            </p>
          </section>
        }
        when={view}
      >
        {(v) => <ClaimView params={v().params} tid={v().payload.tid} />}
      </Show>
    </div>
  );
}
