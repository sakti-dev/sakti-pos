import QRCode from "qrcode";
import { createSignal, For, onSettled, Show } from "solid-js";

import { api, type Knobs, type TenantView } from "../api";

const DOH_SERVERS = [
  { label: "Cloudflare", url: "https://cloudflare-dns.com/dns-query" },
  { label: "Google", url: "https://dns.google/resolve" },
  { label: "Control D", url: "https://freedns.controld.com/p2" },
];

const RATE_PRESETS = [
  {
    label: "Burst (skema warung)",
    value: "6M/20M 40M/90M 3M/6M 32/32 8 2M/4M",
  },
  { label: "Tanpa pembatasan", value: "off" },
];

export const Wizard = (props: {
  onDone: () => void;
  view: { page: "tenants" } | { page: "wizard"; slug?: string };
}) => {
  const editSlug = props.view.page === "wizard" ? props.view.slug : undefined;
  const [name, setName] = createSignal("");
  const [apiPassword, setApiPassword] = createSignal("");
  const [dnsMode, setDnsMode] = createSignal<"doh" | "isp">("isp");
  const [dohServer, setDohServer] = createSignal(DOH_SERVERS[0]?.url ?? "");
  const [dnsServers, setDnsServers] = createSignal("1.1.1.1,8.8.8.8");
  const [lanSubnet, setLanSubnet] = createSignal("192.168.1.0/24");
  const [rateLimit, setRateLimit] = createSignal(
    RATE_PRESETS[0]?.value ?? "off"
  );
  const [extraDomainsRaw, setExtraDomainsRaw] = createSignal("");
  const [romon, setRomon] = createSignal(true);
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [result, setResult] = createSignal<TenantView | null>(null);
  const [qr, setQr] = createSignal("");

  // edit mode: prefill from the stored snapshot
  onSettled(() => {
    if (!editSlug) {
      return;
    }
    void api.getTenant(editSlug).then((detail) => {
      if (!detail) {
        setError("Warung tidak ditemukan");
        return;
      }
      setName(detail.tenant.name);
      const knobs = (detail.config ?? {}) as Record<string, unknown>;
      if (typeof knobs.dnsMode === "string") {
        setDnsMode(knobs.dnsMode as "doh" | "isp");
      }
      if (typeof knobs.dohServer === "string") {
        setDohServer(knobs.dohServer);
      }
      if (typeof knobs.dnsServers === "string") {
        setDnsServers(knobs.dnsServers);
      }
      if (typeof knobs.lanSubnet === "string") {
        setLanSubnet(knobs.lanSubnet);
      }
      if (typeof knobs.rateLimit === "string") {
        setRateLimit(knobs.rateLimit);
      }
      if (Array.isArray(knobs.extraDomains)) {
        setExtraDomainsRaw((knobs.extraDomains as string[]).join(", "));
      }
      if (typeof knobs.romon === "boolean") {
        setRomon(knobs.romon);
      }
    });
  });

  const knobsFromForm = (): Knobs => ({
    dnsMode: dnsMode(),
    dnsServers: dnsServers(),
    dohServer: dohServer(),
    extraDomains: extraDomainsRaw()
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean),
    lanSubnet: lanSubnet(),
    rateLimit: rateLimit(),
    romon: romon(),
  });

  const submit = async (event: Event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    const outcome = editSlug
      ? await api.updateTenant(editSlug, knobsFromForm())
      : await api.createTenant({
          apiPassword: apiPassword(),
          knobs: knobsFromForm(),
          name: name(),
        });
    setBusy(false);
    if (outcome.error || !outcome.tenant) {
      setError(outcome.error ?? "gagal");
      return;
    }
    const tenant = outcome.tenant;
    setResult(tenant);
    if (tenant.scriptUrl) {
      setQr(
        await QRCode.toDataURL(tenant.scriptUrl, { margin: 1, width: 180 })
      );
    }
  };

  const copyUrl = async () => {
    const url = result()?.scriptUrl ?? "";
    await navigator.clipboard.writeText(url);
  };

  return (
    <div>
      <h2>
        {editSlug ? `Atur onboarding — ${name() || editSlug}` : "Warung baru"}
      </h2>
      <Show fallback={<p class="hint">Memuat…</p>} when={!editSlug || name()}>
        <form onSubmit={submit}>
          <div class="card">
            <Show when={!editSlug}>
              <label for="w-name">Nama warung</label>
              <input
                id="w-name"
                minlength={2}
                onInput={(e) => setName(e.currentTarget.value)}
                placeholder="Warung Kopi Senja"
                required
                value={name()}
              />
              <label for="w-apipass">
                Password REST router (user hotspot-api)
              </label>
              <input
                id="w-apipass"
                onInput={(e) => setApiPassword(e.currentTarget.value)}
                placeholder="untuk section [10] script"
                type="password"
                value={apiPassword()}
              />
              <p class="hint">
                Dipakai script untuk membuat user REST di router. Bisa diubah
                nanti.
              </p>
            </Show>

            <label for="w-dnsmode">Mode DNS</label>
            <select
              id="w-dnsmode"
              onChange={(e) =>
                setDnsMode(e.currentTarget.value as "doh" | "isp")
              }
              value={dnsMode()}
            >
              <option value="isp">ISP (plain :53)</option>
              <option value="doh">DoH (terenkripsi, verify sertifikat)</option>
            </select>

            <Show when={dnsMode() === "doh"}>
              <label for="w-doh">Server DoH</label>
              <select
                id="w-doh"
                onChange={(e) => setDohServer(e.currentTarget.value)}
                value={dohServer()}
              >
                <For each={DOH_SERVERS}>
                  {(server) => (
                    <option value={server.url}>{server.label}</option>
                  )}
                </For>
              </select>
            </Show>

            <label for="w-dnsservers">
              DNS upstream (fallback :53, pisah koma)
            </label>
            <input
              id="w-dnsservers"
              onInput={(e) => setDnsServers(e.currentTarget.value)}
              value={dnsServers()}
            />

            <label for="w-lan">Subnet LAN hotspot</label>
            <input
              id="w-lan"
              onInput={(e) => setLanSubnet(e.currentTarget.value)}
              placeholder="192.168.1.0/24"
              value={lanSubnet()}
            />

            <label for="w-rate">Batas bandwidth voucher</label>
            <select
              id="w-rate"
              onChange={(e) => setRateLimit(e.currentTarget.value)}
              value={rateLimit()}
            >
              <For each={RATE_PRESETS}>
                {(preset) => (
                  <option value={preset.value}>{preset.label}</option>
                )}
              </For>
            </select>

            <label for="w-extra">Domain ekstra pra-login (pisah koma)</label>
            <input
              id="w-extra"
              onInput={(e) => setExtraDomainsRaw(e.currentTarget.value)}
              placeholder="warung.ac.id"
              value={extraDomainsRaw()}
            />

            <label
              style={{ display: "flex", gap: "8px", "align-items": "center" }}
            >
              <input
                checked={romon()}
                onChange={(e) => setRomon(e.currentTarget.checked)}
                style={{ width: "auto" }}
                type="checkbox"
              />
              Aktifkan RoMON (manajemen jarak jauh via hAP)
            </label>
          </div>

          <Show when={error()}>
            <p class="error">{error()}</p>
          </Show>
          <div class="row">
            <button disabled={busy()} type="submit">
              {busy() ? "…" : editSlug ? "Simpan perubahan" : "Buat warung"}
            </button>
            <button class="secondary" onClick={props.onDone} type="button">
              Batal
            </button>
          </div>
        </form>

        <Show when={result()}>
          <div class="result">
            <h3>Onboarding siap</h3>
            <p class="hint">
              Jalankan DI ROUTER warung (Winbox/SSH), satu perintah — script
              mengatur semuanya sampai hotspot aktif:
            </p>
            <code>
              {'/tool fetch url="' +
                (result()?.scriptUrl ?? "") +
                '" dst-path=onboard.rsc'}
            </code>
            <code>{"/import file-name=onboard.rsc"}</code>
            <div class="row">
              <a
                href={result()?.scriptUrl ?? "#"}
                rel="noreferrer"
                target="_blank"
              >
                <button class="secondary" type="button">
                  Buka .rsc
                </button>
              </a>
              <button class="secondary" onClick={copyUrl} type="button">
                Copy URL script
              </button>
            </div>
            <Show when={qr()}>
              <img alt="QR script URL" class="qr" src={qr()} />
            </Show>
            <p class="hint">
              URL script stabil — setelah knob diubah, tinggal import ulang di
              router.
            </p>
          </div>
        </Show>
      </Show>
    </div>
  );
};
