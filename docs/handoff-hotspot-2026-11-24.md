# HANDOFF — Platform Voucher WiFi Hotspot (`umkm-hotspot`)

> Dokumen handoff untuk agent berikutnya. Semua state, keputusan, jebakan, dan
> pekerjaan terbuka soal platform hotspot di monorepo `sakti-pos`.
> Terakhir diperbarui: 2026-11-24. Secrets TIDAK ada di dokumen ini — semuanya
> di `packages/deploy/.env` (prod) dan `apps/hotspot-api/.dev.vars` (dev).

## 1. Produk & arsitektur (besar)

Platform multi-tenant: warung (UMKM) deploy voucher WiFi hotspot MikroTik.
Satu file `.rsc` onboarding yang mengatur SEMUANYA di router — infra + hotspot
+ captive portal + fetch bundle portal + Tunnel.id/VPN SSTP client.

**Serving topology (FINAL, jangan diubah-ngubah tanpa alasan kuat):**

| Permintaan | Dilayani | Keterangan |
|---|---|---|
| `hotspot.hieka.id/` | **Cloudflare Pages** project `umkm-hotspot-console` | landing page platform (root `index.html`) |
| `hotspot.hieka.id/console/*` | Pages | SPA admin console (SolidJS 2, base `/console/`) |
| `hotspot.hieka.id/console/api/*` | **Worker** `umkm-hotspot-api` (zone routes) | API console (Elysia) |
| `/api/v1/*`, `/script/*`, `/portal-data/*`, `/portal-file/*` | Worker (zone routes) | guest API, onboarding .rsc, portal data |

- Zone routes NON-exclusive (bukan `custom_domain: true` — itu pernah memblokir
  verifikasi domain Pages dengan AAAA `100::` read-only).
- SPA fallback dari R2 sudah DICABUT (`serveSpa` dihapus dari `src/index.ts`).
- `/admin/*` → 301 ke `/console/*`.
- Custom domain Pages attached ke `hotspot.hieka.id` ✓; zone id
  `c3588fc8672b58bea771f7fc6d332a32`.

**Apps:**

- `apps/hotspot-api` — worker inti (Elysia + wrangler). R2 `SPA` (storage),
  service binding `SAKTI_API` → `umkm-smart-api` (worker→worker fetch publik
  diblokir di prod — 502 — selalu pakai binding).
- `apps/hotspot-admin` — SPA SolidJS 2 (`solid-js ^2.0.0`, `@solidjs/web`,
  `@solidjs/vite-plugin`, `@solidjs/router ^2.0.0-next`). Build script bikin
  landing di root + SPA di `console/` + `_redirects`.
- `apps/hotspot-portal` — bundle template portal router-hosted (login.html SPA,
  native pages alogin/status/error dengan tema Studio; native pages di-bypass
  dari Solid build agar `$(...)` RouterOS selamat). Build gate ≤ 1.5 MB.
- `packages/hotspot-db` — schema Drizzle (Turso, business DB yang sama; kolom
  `config` JSON + `script_code`). Migration 0003 sudah di-apply ke Turso.

## 2. Alur voucher & peran SSTP (PENTING — konsep approved owner)

- Tenant punya `script_code` 32-hex (bearer capability untuk GET
  `/script/<code>` → download onboarding .rsc penuh) + `secret` (HMAC voucher).
- Guest login di portal LOKAL di router. Klaim voucher (split payload + HMAC)
  terjadi POST-login → full access.
- **Cloud → router REST API HANYA lewat tunnel SSTP** (worker fetch
  `tenant.router_rest_url`, buat user hotspot saat customer klaim).
  Tanpa SSTP = produk mati. Ini WAJIB di onboarding + wizard (koreksi keras
  dari owner — jangan pernah menganggapnya "manual/out of scope" lagi).
- **Provider-agnostic**: kredensial VPN (server hostname, username, password)
  = input per-tenant, bukan knob ber-default. `tunnelSubnet` DIHAPUS sebagai
  knob — subnet di-DERIVE dari IP antarmuka SSTP setelah konek (lihat §4).
- `tunnelUser`/`tunnelPassword`/`tunnelServer` tersimpan di kolom `config`
  tenant, ter-embed HANYA di section [11] script.

## 3. Onboarding `.rsc` — struktur section

`apps/hotspot-api/src/routes/onboard.ts` — `renderOnboardingRsc(input)`,
manifest-driven (fetch per-file dari template bundle, size-verified):

```
[0] pre-flight (abort tanpa internet / RouterOS < 7)
[1] backup, [2] ntp, [3] identity, [4] lan, [5] dns, [6] walled-garden,
[7] nat force-dns, [8] firewall, [9] hotspot
[10] api user (REST via tunnel; kredensial dari input, bukan repo)
[11] tunnel — SSTP client (provider-agnostic) + WAIT-CONNECT + DERIVE subnet
     + lock www REST ke subnet derived. Gagal konek 90 detik → :error ABORT
[12] romon (opsional, knob romon)
[13] portal — fetch bundle template + branding per-tenant (/portal-data/:code)
```

- Knob tetap di `OnboardingKnobs` (`DEFAULT_KNOBS` di `script-code.ts`):
  `dnsMode` (isp|doh), `dnsServers`, `dohServer`, `lanSubnet`, `portalDomain`,
  `portalBaseline`, `rateLimit`, `romon`, `wanBandwidthMbps`.
  `extraDomains` dan `tunnelSubnet` sudah DICABUT (portal kini lokal di
  router; subnet tunnel di-derive).
- Konfigurasi tenant = **overrides-only**: update menyimpan hanya knob yang
  diisi; NULL/absent mengikuti `DEFAULT_KNOBS` terbaru (pola "Auto").
- `verify-doh-cert=yes` untuk mode DoH + bootstrap CA dari curl.se +
  builtin anchors di-gate RouterOS ≥ 7.19.
- Rate limit voucher = skema burst otomatis (normal 6/20 Mbps, burst 40/90
  @32s pertama, terjamin 2/4). `wanBandwidthMbps` = input WAJIB wizard
  (numeric), bahan preset burst per warung masa depan.

## 4. Console admin (`apps/hotspot-admin`)

- Solid-router: `RequireAuth` = layout route (protected children saja),
  `/login` unguarded. App entry bootstrap container via JS (bukan `#root`
  statis); favicon di-inject via JS.
- **Auth delegasi**: `/console/api/auth/*` proxy verbatim ke sakti worker
  (`API_URL=https://umkm-smart.hieka.id`); tiap call tenants re-validasi
  bearer via `/api/v1/ai/authorize` + `INTERNAL_KEY`; prod via service
  binding `SAKTI_API`.
- CRUD tenant: `admin-tenants.ts` (`createTenantOutcome`, `updateTenantOutcome`
  overrides-only, `sanitizeKnobs` whitelist `KNOWN_KNOB_KEYS`), scope ketat
  per `merchantId`. Create menghasilkan `script_code` + `secret` + simpan
  `restBaseUrl` (body) → kolom `router_rest_url` (prefix `https://` otomatis
  kalau user isi tanpa scheme).
- **Wizard pakai formisch + valibot** (schema-first):
  - `@formisch/solid@1.3.0`, entry **`@formisch/solid/v2`** (SolidJS 2) +
    `valibot@1.5.0`.
  - Schema dinamis: field create-only (`name`, `apiPassword`, `restBaseUrl`)
    dibangun `reqWhen(editing, ...)` — wajib di create, optional di edit.
    `editing` dipatok sekali saat mount.
  - Solid 2 quirks yang sudah ditembus: keyed `<Show>` callback menerima
    **Accessor** (unwrap pakai `errors()[0]`), keyed callback wajib ≥1 param.
  - Prefill edit via `setInput(form, { input: {...} })`.
- Dropdown DoH (frontend-curated, sanitasi server didefer — risiko minim):
  Cloudflare, Cloudflare Security, Cloudflare Family, Control D p1/p2/p3/
  family, Google (urutan paling akhir, permintaan owner).
- Label VPN card (permintaan owner): **Server Hostname** (= connect-to SSTP),
  **Remote Address** (domain+port REST publik), Username/Password SSTP.
- Landing page `landing.html` + html punya **BUILD STAMP** (UTC) — view-source
  untuk verifikasi versi live tanpa berdebat dengan cache.

## 5. Deploy (runbook ringkas — detail proven di skill
`umkm-hotspot-development/references/deploy-hotspot.md`)

- **Worker**: dari `apps/hotspot-api`:
  `bunx wrangler deploy --env "" --var TURSO_DATABASE_URL:<libsql://…>
  --var API_URL:https://umkm-smart.hieka.id --var GOOGLE_CLIENT_ID:<gid>`.
  - **EMPTY-VAR TRAP**: wrangler terima `--var` dengan nilai kosong dan
    deploy "sukses" → 500 di semua jalur DB (pernah kejadian). Var diambil
    eksplisit dari `packages/deploy/.env` tiap deploy (key:
    `BUSINESS_TURSO_DATABASE_URL` — normalisasi `turso://`→`libsql://` — dan
    `GOOGLE_CLIENT_ID`).
  - Jangan `--bun`; jangan lupa `--env ""`.
- **Pages**: `cd apps/hotspot-admin && bun run build` lalu
  `bunx wrangler pages deploy dist/client --project-name umkm-hotspot-console
  --branch main`.
- **STALE-EDGE-CACHE**: kalau user bilang "still not updated" padahal deploy
  sukses → purge zone cache (`POST /zones/<zone>/purge_cache`,
  `{"purge_everything":true}`, token = MCP token `cloudflare-api` di
  `~/.hermes/config.yaml`).
- Smoke: `/script/<32-hex-unknown>` → 404; `/console/api/me` → 401; `/` → 200
  landing; `/console/login` → 200.
- Secrets worker (harus ada semua): `VOUCHER_SECRET`, `TURSO_AUTH_TOKEN`,
  `TUNNEL_API_PASS`, `HOTSPOT_INTERNAL_KEY`, `INTERNAL_KEY` + binding
  `SAKTI_API` + vars di atas.
- Template publish: `POST /api/v1/portal-template/<id>/publish` header
  `x-internal-key: <HOTSPOT_INTERNAL_KEY>`, body zip (login.html di root).
  Pilot tenant pakai template id `default`.

## 6. Verifikasi lokal

- Worker tests: `cd apps/hotspot-api && bunx vitest run` (**137/137** hijau;
  selalu per-app, BUKAN dari repo root).
- Worker tsc: `bunx tsc --noEmit -p tsconfig.json` (juga per-app).
- Admin: `bunx tsc --noEmit -p tsconfig.json` + `bun run build` (2× "✓ built").
- Package manager Bun; jangan `bun test` untuk worker (pakai vitest).

## 7. Riwayat terbaru (state HEAD)

Urut commit terkini (semua sudah di-deploy ke prod kecuali disebut lain):

1. `da71238`/`7f95c55`/`aeee15e` — wizard LAN subnet "Auto" + overrides-only.
2. `0099d02` — build stamp.
3. `671e04f` — SSTP masuk generator ([11]) + wizard; `extraDomains` dicabut.
4. `d969d17` — kredensial SSTP provider-agnostic (bukan knob ber-default);
   renderer gagal keras kalau kredensial kurang.
5. `2b28002` — `tunnelSubnet` dicabut; derive subnet pasca-connect + ABORT
   kalau gagal konek; www REST dikunci SETELAH derive.
6. `151ae72`/`f10312c` — field REST → "Remote Address" (host+port, scheme
   https auto), label "Server Hostname".
7. `b037c25` — `wanBandwidthMbps` wajib (default 50, numeric).
8. `18282e1`/`4c62e1f` — formisch+valibot masuk; wizard refactor schema-first.
9. `7cc9f57`/`b67e908` — dropdown DoH diperkaya, Google ke urutan akhir.

Prod: worker versi `3a2810d5`-era (setelahnya hanya Pages yang berulang
deploy; worker terakhir deploy saat SSTP derive). Pages terakhir: `dc22d5dd`.

## 8. Pekerjaan terbuka / known rough edges

1. **`.rsc` belum pernah divalidasi di router nyata.** Rencana owner: re-onboard
   bersih warmindo (guinea pig) via `/script/<code>`. Warmindo export baseline:
   `docs/runbooks/warmindo-config-export.rsc`.
2. **Validasi angka server-side belum ada** — `wanBandwidthMbps` dll hanya
   divalidasi client (formisch). `sanitizeKnobs` masih string-permissive.
   Owner sudah tahu; minta ijin dulu kalau mau memperketat.
3. **www-ssl + cert `rest-ssl`** (di warmindo live) belum di-generate di
   onboarding — REST MVP jalan via `www` plain yang di-restrict ke subnet
   tunnel (derived). SSL upgrade menyusul.
4. **Design doc §6** (`docs/plans/2026-11-13-hotspot-platform-design.md`)
   masih mengklaim "Tunnel.id manual" — PERLU revisi (SSTP sekarang provisioned).
5. Derive subnet pakai asumsi /24 (tiga oktet pertama). Kalau provider pakai
   range aneh, baru tambahkan knob override.
6. `claim.test.tsx` RED + polusi infra tes era `umkm-hotspot` lama — cek saat
   sentuh portals lagi (kemungkinan superseded pivot).
7. Regresi warmindo lama (captive redirect mati) sengaja TIDAK diobatin —
   re-onboard bersih = reset. Export lama ada di `/tmp/warmindo-now.rsc`.
8. Debug logging `[admin-debug]` di bundle admin masih ada — cabut saat
   menstabilkan (owner sudah setuju konsepnya).

## 9. Gotchas lingkungan (lesson learned, jangan diulang)

- `pkill -f wrangler dev` = self-kill (SIGTERM ke diri sendiri karena pattern
  match command sendiri) → pakai `ps` + `kill` spesifik / `pkill -x`.
- Shell zsh user aktif **noclobber** → redirect ke file lama gagal; pakai `>|`.
- Solid 2: `<Show>` keyed callback menerima Accessor (unwrap `()`), wajib
  param; `onSettled` di module scope = fatal (blank screen); children `<Show>`
  eager evaluation pernah bikin 401 saat di halaman login.
- vitest dari repo root = 25 gagal artifact workspace.
- curl ke `*.pages.dev` gagal SSL (exit 35) dari network ISP Indonesia — bukan
  indikasi deploy gagal; pakai custom domain untuk verifikasi.
- Admin env typing: jangan buang waktu augmentasi `Env` cloudflare workers —
  satu titik cast `AdminEnv` di `adminDeps`.
- Owner review visual tajam: padding/spacing jelek = rebuild; section redundan
  dipertanyakan; form = input-only (jangan tampilkan tabel/chart saat authoring).
- Owner copy-paste nilai (ID, token, config) = ground truth; jangan re-verifikasi
  dari screenshot.

## 10. Cek kesehatan cepat (prod)

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://hotspot.hieka.id/                      # 200 landing
curl -s -o /dev/null -w "%{http_code}\n" https://hotspot.hieka.id/console/login         # 200
curl -s -o /dev/null -w "%{http_code}\n" https://hotspot.hieka.id/console/api/me        # 401
curl -s -o /dev/null -w "%{http_code}\n" https://hotspot.hieka.id/script/<32hex-unknown> # 404
```
