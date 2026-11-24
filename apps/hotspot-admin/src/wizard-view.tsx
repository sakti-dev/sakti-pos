import QRCode from "qrcode";
import { useNavigate, useParams } from "@solidjs/router";
import { createSignal, For, onSettled, Show } from "solid-js";

import { api, type Knobs } from "./api";

const DOH_SERVERS = [
  { label: "Cloudflare", url: "https://cloudflare-dns.com/dns-query" },
  { label: "Google", url: "https://dns.google/resolve" },
  { label: "Control D", url: "https://freedns.controld.com/p2" },
];

export default function Wizard() {
  const params = useParams();
  const navigate = useNavigate();
  const slug = () => params.slug; // /t/:slug → edit; /wizard → create
  const [name, setName] = createSignal("");
  const [apiPassword, setApiPassword] = createSignal("");
  const [dnsMode, setDnsMode] = createSignal<"doh" | "isp">("isp");
  const [dohServer, setDohServer] = createSignal(DOH_SERVERS[0]?.url ?? "");
  const [dnsServers, setDnsServers] = createSignal("1.1.1.1,8.8.8.8");
  const [lanSubnet, setLanSubnet] = createSignal("192.168.1.0/24");
  const [tunnelServer, setTunnelServer] = createSignal("");
  const [tunnelUser, setTunnelUser] = createSignal("");
  const [tunnelPassword, setTunnelPassword] = createSignal("");
  const [restPort, setRestPort] = createSignal("");
  const [romon, setRomon] = createSignal(true);
  const [wanBandwidth, setWanBandwidth] = createSignal("");
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [result, setResult] = createSignal<{ scriptUrl: string | null } | null>(null);
  const [qr, setQr] = createSignal("");
  const [loaded, setLoaded] = createSignal(!slug());

  // edit mode: prefill from the stored snapshot
  onSettled(() => {
    const current = slug();
    if (!current) {
      return;
    }
    void api.getTenant(current).then((detail) => {
      if (!detail) {
        setError("Warung tidak ditemukan");
        setLoaded(true);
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
      if (typeof knobs.romon === "boolean") {
        setRomon(knobs.romon);
      }
      if (typeof knobs.wanBandwidthMbps === "string") {
        setWanBandwidth(knobs.wanBandwidthMbps);
      }
      setLoaded(true);
    });
  });

  const knobsFromForm = (): Knobs => {
    const knobs: Knobs = {
      dnsMode: dnsMode(),
      dnsServers: dnsServers(),
      dohServer: dohServer(),
      romon: romon(),
      tunnelPassword: tunnelPassword(),
      tunnelServer: tunnelServer(),
      tunnelUser: tunnelUser().trim(),
    };
    if (lanSubnet().trim()) {
      knobs.lanSubnet = lanSubnet().trim();
    }
    if (wanBandwidth().trim()) {
      knobs.wanBandwidthMbps = wanBandwidth().trim();
    }
    return knobs;
  };

  const submit = async (event: Event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    const current = slug();
    const outcome = current
      ? await api.updateTenant(current, knobsFromForm())
      : await api.createTenant({
          apiPassword: apiPassword(),
          knobs: knobsFromForm(),
          name: name(),
          restBaseUrl:
            tunnelServer().trim() && restPort().trim()
              ? `https://${tunnelServer().trim()}:${restPort().trim()}`
              : undefined,
        });
    setBusy(false);
    if (outcome.error || !outcome.tenant) {
      setError(outcome.error ?? "gagal");
      return;
    }
    const tenant = outcome.tenant;
    setResult(tenant);
    if (tenant.scriptUrl) {
      setQr(await QRCode.toDataURL(tenant.scriptUrl, { margin: 1, width: 180 }));
    }
  };

  const copyUrl = async () => {
    await navigator.clipboard.writeText(result()?.scriptUrl ?? "");
  };

  return (
    <div>
      <h2>
        {slug()
          ? `Atur onboarding — ${name() || slug()}`
          : "Warung baru"}
      </h2>
      <Show fallback={<p class="hint">Memuat…</p>} when={loaded()}>
        <form onSubmit={submit}>
          <div class="card">
            <Show when={!slug()}>
              <label for="w-name">Nama warung</label>
              <input
                id="w-name"
                required
                minlength={2}
                placeholder="Warung Kopi Senja"
                value={name()}
                onInput={(e) => setName(e.currentTarget.value)}
              />
              <label for="w-apipass">Password REST router (user hotspot-api)</label>
              <input
                id="w-apipass"
                type="password"
                placeholder="untuk section [10] script"
                value={apiPassword()}
                onInput={(e) => setApiPassword(e.currentTarget.value)}
              />
              <p class="hint">
                Dipakai script untuk membuat user REST di router. Bisa diubah nanti.
              </p>
            </Show>

            <label for="w-dnsmode">Mode DNS</label>
            <select
              id="w-dnsmode"
              value={dnsMode()}
              onChange={(e) => setDnsMode(e.currentTarget.value as "doh" | "isp")}
            >
              <option value="isp">Normal (DNS langsung)</option>
              <option value="doh">DoH (terenkripsi, verify sertifikat)</option>
            </select>

            <Show when={dnsMode() === "doh"}>
              <label for="w-doh">Server DoH</label>
              <select
                id="w-doh"
                value={dohServer()}
                onChange={(e) => setDohServer(e.currentTarget.value)}
              >
                <For each={DOH_SERVERS}>
                  {(server) => <option value={server.url}>{server.label}</option>}
                </For>
              </select>
            </Show>

            <label for="w-dnsservers">DNS upstream (pisah koma)</label>
            <input
              id="w-dnsservers"
              value={dnsServers()}
              onInput={(e) => setDnsServers(e.currentTarget.value)}
            />

            <label for="w-lan">Subnet LAN hotspot</label>
            <input
              id="w-lan"
              placeholder="Auto"
              value={lanSubnet()}
              onInput={(e) => setLanSubnet(e.currentTarget.value)}
            />
            <p class="hint">
              Kosongkan untuk otomatis (default 192.168.1.0/24). Isi kalau
              subnet itu sudah dipakai jaringan lain.
            </p>

            <label for="w-wan">Kecepatan internet warung (Mbps) — opsional</label>
            <input
              id="w-wan"
              placeholder="50"
              value={wanBandwidth()}
              onInput={(e) => setWanBandwidth(e.currentTarget.value)}
            />
            <p class="hint">
              Dipakai untuk menyusun preset burst yang pas dengan kualitas
              internet warung. Untuk sekarang, voucher customer memakai skema
              burst bawaan: normal 6/20 Mbps, burst hingga 40/90 Mbps pada
              32 detik pertama, terjamin rata-rata 2/4 Mbps.
            </p>

            <div class="card" style={{ margin: "16px 0" }}>
              <h3>VPN SSTP — jalur REST API dari cloud</h3>
              <p class="hint">
                Wajib: tanpa tunnel ini, server gak bisa membuat user voucher
                di router saat customer klaim. Kredensialnya dari provider
                SSTP yang dipakai warung (Tunnel.id atau lainnya).
              </p>
              <label for="w-tunnel-server">Server SSTP (connect-to)</label>
              <input
                id="w-tunnel-server"
                required
                placeholder="mis. sin18.tunnel.id"
                value={tunnelServer()}
                onInput={(e) => setTunnelServer(e.currentTarget.value)}
              />
              <label for="w-tunnel-user">Username SSTP</label>
              <input
                id="w-tunnel-user"
                required
                placeholder="username dari provider SSTP"
                value={tunnelUser()}
                onInput={(e) => setTunnelUser(e.currentTarget.value)}
              />
              <label for="w-tunnel-pass">Password SSTP</label>
              <input
                id="w-tunnel-pass"
                required
                type="password"
                value={tunnelPassword()}
                onInput={(e) => setTunnelPassword(e.currentTarget.value)}
              />
              <label for="w-resturl">Port REST (di server yang sama)</label>
              <input
                id="w-resturl"
                required
                inputmode="numeric"
                placeholder="mis. 8443"
                value={restPort()}
                onInput={(e) => setRestPort(e.currentTarget.value)}
              />
              <p class="hint">
                Server menghubungi router di
                {" "}
                {tunnelServer().trim() && restPort().trim()
                  ? `https://${tunnelServer().trim()}:${restPort().trim()}`
                  : "https://<server>:<port>"}
              </p>
            </div>

            <label
              for="w-romon"
              style={{ display: "flex", gap: "8px", "align-items": "center" }}
            >
              <input
                checked={romon()}
                id="w-romon"
                style={{ width: "auto" }}
                type="checkbox"
                onChange={(e) => setRomon(e.currentTarget.checked)}
              />
              Aktifkan RoMON (manajemen jarak jauh via hAP)
            </label>
          </div>

          <Show when={error()}>
            <p class="error">{error()}</p>
          </Show>
          <div class="row">
            <button disabled={busy()} type="submit">
              {busy() ? "…" : slug() ? "Simpan perubahan" : "Buat warung"}
            </button>
            <button class="secondary" type="button" onClick={() => navigate("/console/")}>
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
            <code>{"/tool fetch url=\"" + (result()?.scriptUrl ?? "") + "\" dst-path=onboard.rsc"}</code>
            <code>{"/import file-name=onboard.rsc"}</code>
            <div class="row">
              <a href={result()?.scriptUrl ?? "#"} rel="noreferrer" target="_blank">
                <button class="secondary" type="button">Buka .rsc</button>
              </a>
              <button class="secondary" type="button" onClick={copyUrl}>
                Copy URL script
              </button>
            </div>
            <Show when={qr()}>
              <img alt="QR script URL" class="qr" src={qr()} />
            </Show>
            <p class="hint">
              URL script stabil — setelah knob diubah, tinggal import ulang di router.
            </p>
          </div>
        </Show>
      </Show>
    </div>
  );
};
