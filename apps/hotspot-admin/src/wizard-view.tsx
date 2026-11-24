import QRCode from "qrcode";
import { useNavigate, useParams } from "@solidjs/router";
import { createSignal, For, onSettled, Show } from "solid-js";
import * as v from "valibot";

import { createForm, Field, Form, setInput } from "@formisch/solid/v2";

import { api, type Knobs } from "./api";

const DOH_SERVERS = [
  { label: "Cloudflare", url: "https://cloudflare-dns.com/dns-query" },
  {
    label: "Cloudflare — Malware Protection",
    url: "https://security.cloudflare-dns.com/dns-query",
  },
  {
    label: "Cloudflare — Family Friendly",
    url: "https://family.cloudflare-dns.com/dns-query",
  },
  { label: "Control D — Malware", url: "https://freedns.controld.com/p1" },
  { label: "Control D — Ads & Tracking", url: "https://freedns.controld.com/p2" },
  { label: "Control D — Social", url: "https://freedns.controld.com/p3" },
  { label: "Control D — Family Friendly", url: "https://freedns.controld.com/family" },
  { label: "Google", url: "https://dns.google/resolve" },
];

const SUBNET_PATTERN = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.0\/24$/u;

/** kosong boleh (Auto), tapi kalau diisi harus format subnet valid */
const SubnetField = v.pipe(
  v.string(),
  v.check(
    (value) => value === "" || SUBNET_PATTERN.test(value),
    "format subnet: x.x.x.0/24 (atau kosong untuk Auto)"
  )
);

/** wajib di create, bebas di edit (field-nya disembunyikan) */
const reqWhen = (required: boolean, message: string) =>
  required ? v.pipe(v.string(), v.nonEmpty(message)) : v.optional(v.string(), "");

export default function Wizard() {
  const params = useParams();
  const navigate = useNavigate();
  const slug = () => params.slug; // /t/:slug → edit; /wizard → create
  // mode dipatok sekali saat mount — tidak berubah dalam lifetime komponen
  const editing = Boolean(slug());
  const [tenantName, setTenantName] = createSignal("");
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [result, setResult] = createSignal<{ scriptUrl: string | null } | null>(null);
  const [qr, setQr] = createSignal("");
  const [loaded, setLoaded] = createSignal(!slug());

  const WizardSchema = v.object({
    name: reqWhen(editing, "isi nama warung"),
    apiPassword: reqWhen(editing, "isi password REST router"),
    dnsMode: v.picklist(["isp", "doh"]),
    dohServer: v.pipe(v.string(), v.nonEmpty("pilih server DoH")),
    dnsServers: v.pipe(v.string(), v.nonEmpty("isi DNS upstream")),
    lanSubnet: SubnetField,
    wanBandwidthMbps: v.pipe(
      v.string(),
      v.nonEmpty("isi kecepatan internet warung"),
      v.regex(/^\d+$/u, "angka saja")
    ),
    tunnelServer: v.pipe(v.string(), v.nonEmpty("isi server hostname VPN")),
    tunnelUser: v.pipe(v.string(), v.nonEmpty("isi username VPN")),
    tunnelPassword: v.pipe(v.string(), v.nonEmpty("isi password VPN")),
    restBaseUrl: reqWhen(editing, "isi remote address"),
    romon: v.boolean(),
  });

  const form = createForm({
    schema: WizardSchema,
    initialInput: {
      name: "",
      apiPassword: "",
      dnsMode: "isp",
      dohServer: DOH_SERVERS[0]?.url ?? "",
      dnsServers: "1.1.1.1,8.8.8.8",
      lanSubnet: "",
      wanBandwidthMbps: "50",
      tunnelServer: "",
      tunnelUser: "",
      tunnelPassword: "",
      restBaseUrl: "",
      romon: true,
    },
  });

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
      setTenantName(detail.tenant.name);
      const knobs = (detail.config ?? {}) as Record<string, unknown>;
      const str = (key: string, fallback: string): string =>
        typeof knobs[key] === "string" ? (knobs[key] as string) : fallback;
      setInput(form, {
        input: {
          name: detail.tenant.name,
          apiPassword: "",
          dnsMode: knobs.dnsMode === "doh" ? "doh" : "isp",
          dohServer: str("dohServer", DOH_SERVERS[0]?.url ?? ""),
          dnsServers: str("dnsServers", "1.1.1.1,8.8.8.8"),
          lanSubnet: str("lanSubnet", ""),
          wanBandwidthMbps: str("wanBandwidthMbps", "50"),
          tunnelServer: str("tunnelServer", ""),
          tunnelUser: str("tunnelUser", ""),
          tunnelPassword: str("tunnelPassword", ""),
          restBaseUrl: "",
          romon: knobs.romon !== false,
        },
      });
      setLoaded(true);
    });
  });

  const submit = async (output: v.InferOutput<typeof WizardSchema>) => {
    setError("");
    setBusy(true);
    const current = slug();
    const knobs: Knobs = {
      dnsMode: output.dnsMode,
      dnsServers: output.dnsServers,
      dohServer: output.dohServer,
      romon: output.romon,
      tunnelPassword: output.tunnelPassword,
      tunnelServer: output.tunnelServer,
      tunnelUser: output.tunnelUser.trim(),
      wanBandwidthMbps: output.wanBandwidthMbps,
    };
    if (output.lanSubnet.trim()) {
      knobs.lanSubnet = output.lanSubnet.trim();
    }
    const restBaseUrl = (() => {
      const ra = output.restBaseUrl.trim();
      if (!ra) return "";
      return /^https?:\/\//.test(ra) ? ra : `https://${ra}`;
    })();
    const outcome = current
      ? await api.updateTenant(current, knobs)
      : await api.createTenant({
          apiPassword: output.apiPassword,
          knobs,
          name: output.name,
          restBaseUrl,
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

  const FieldError = (props: { errors: [string, ...string[]] | null }) => (
    <Show when={props.errors}>
      {(errors) => <p class="error">{errors()[0]}</p>}
    </Show>
  );

  return (
    <div>
      <h2>
        {slug()
          ? `Atur onboarding — ${tenantName() || slug()}`
          : "Warung baru"}
      </h2>
      <Show fallback={<p class="hint">Memuat…</p>} when={loaded()}>
        <Form of={form} onSubmit={submit}>
          <div class="card">
            <Show when={!slug()}>
              <Field of={form} path={["name"]}>
                {(field) => (
                  <>
                    <label for="w-name">Nama warung</label>
                    <input
                      {...field.props}
                      id="w-name"
                      placeholder="Warung Kopi Senja"
                      value={field.input}
                    />
                    <FieldError errors={field.errors} />
                  </>
                )}
              </Field>
              <Field of={form} path={["apiPassword"]}>
                {(field) => (
                  <>
                    <label for="w-apipass">
                      Password REST router (user hotspot-api)
                    </label>
                    <input
                      {...field.props}
                      id="w-apipass"
                      placeholder="untuk section [10] script"
                      type="password"
                      value={field.input}
                    />
                    <p class="hint">
                      Dipakai script untuk membuat user REST di router. Bisa
                      diubah nanti.
                    </p>
                    <FieldError errors={field.errors} />
                  </>
                )}
              </Field>
            </Show>

            <Field of={form} path={["dnsMode"]}>
              {(dnsField) => (
                <>
                  <label for="w-dnsmode">Mode DNS</label>
                  <select {...dnsField.props} id="w-dnsmode">
                    <option selected={dnsField.input === "isp"} value="isp">
                      Normal (DNS langsung)
                    </option>
                    <option selected={dnsField.input === "doh"} value="doh">
                      DoH (terenkripsi, verify sertifikat)
                    </option>
                  </select>

                  <Show when={dnsField.input === "doh"}>
                    <Field of={form} path={["dohServer"]}>
                      {(field) => (
                        <>
                          <label for="w-doh">Server DoH</label>
                          <select {...field.props} id="w-doh">
                            <For each={DOH_SERVERS}>
                              {(server) => (
                                <option
                                  selected={field.input === server.url}
                                  value={server.url}
                                >
                                  {server.label}
                                </option>
                              )}
                            </For>
                          </select>
                        </>
                      )}
                    </Field>
                  </Show>
                </>
              )}
            </Field>

            <Field of={form} path={["dnsServers"]}>
              {(field) => (
                <>
                  <label for="w-dnsservers">DNS upstream (pisah koma)</label>
                  <input
                    {...field.props}
                    id="w-dnsservers"
                    value={field.input}
                  />
                  <FieldError errors={field.errors} />
                </>
              )}
            </Field>

            <Field of={form} path={["lanSubnet"]}>
              {(field) => (
                <>
                  <label for="w-lan">Subnet LAN hotspot</label>
                  <input
                    {...field.props}
                    id="w-lan"
                    placeholder="Auto"
                    value={field.input}
                  />
                  <p class="hint">
                    Kosongkan untuk otomatis (default 192.168.1.0/24). Isi
                    kalau subnet itu sudah dipakai jaringan lain.
                  </p>
                  <FieldError errors={field.errors} />
                </>
              )}
            </Field>

            <Field of={form} path={["wanBandwidthMbps"]}>
              {(field) => (
                <>
                  <label for="w-wan">Kecepatan internet warung (Mbps)</label>
                  <input
                    {...field.props}
                    id="w-wan"
                    inputmode="numeric"
                    placeholder="50"
                    value={field.input}
                  />
                  <p class="hint">
                    Dipakai untuk menyusun preset burst yang pas dengan
                    kualitas internet warung. Untuk sekarang, voucher customer
                    memakai skema burst bawaan: normal 6/20 Mbps, burst hingga
                    40/90 Mbps pada 32 detik pertama, terjamin rata-rata 2/4
                    Mbps.
                  </p>
                  <FieldError errors={field.errors} />
                </>
              )}
            </Field>

            <div class="card" style={{ margin: "16px 0" }}>
              <h3>VPN SSTP — jalur REST API dari cloud</h3>
              <p class="hint">
                Wajib: tanpa tunnel ini, server gak bisa membuat user voucher
                di router saat customer klaim. Kredensialnya dari provider
                SSTP yang dipakai warung (Tunnel.id atau lainnya).
              </p>
              <Field of={form} path={["tunnelServer"]}>
                {(field) => (
                  <>
                    <label for="w-tunnel-server">Server Hostname</label>
                    <input
                      {...field.props}
                      id="w-tunnel-server"
                      placeholder="mis. sin18.tunnel.id"
                      value={field.input}
                    />
                    <FieldError errors={field.errors} />
                  </>
                )}
              </Field>
              <Field of={form} path={["tunnelUser"]}>
                {(field) => (
                  <>
                    <label for="w-tunnel-user">Username SSTP</label>
                    <input
                      {...field.props}
                      id="w-tunnel-user"
                      placeholder="username dari provider SSTP"
                      value={field.input}
                    />
                    <FieldError errors={field.errors} />
                  </>
                )}
              </Field>
              <Field of={form} path={["tunnelPassword"]}>
                {(field) => (
                  <>
                    <label for="w-tunnel-pass">Password SSTP</label>
                    <input
                      {...field.props}
                      id="w-tunnel-pass"
                      type="password"
                      value={field.input}
                    />
                    <FieldError errors={field.errors} />
                  </>
                )}
              </Field>
              <Field of={form} path={["restBaseUrl"]}>
                {(field) => (
                  <>
                    <label for="w-resturl">Remote Address</label>
                    <input
                      {...field.props}
                      id="w-resturl"
                      placeholder="mis. sin18.tunnel.id:8443"
                      value={field.input}
                    />
                    <FieldError errors={field.errors} />
                  </>
                )}
              </Field>
            </div>

            <Field of={form} path={["romon"]}>
              {(field) => (
                <label
                  for="w-romon"
                  style={{ display: "flex", gap: "8px", "align-items": "center" }}
                >
                  <input
                    {...field.props}
                    checked={!!field.input}
                    id="w-romon"
                    style={{ width: "auto" }}
                    type="checkbox"
                  />
                  Aktifkan RoMON (manajemen jarak jauh via hAP)
                </label>
              )}
            </Field>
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
        </Form>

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
