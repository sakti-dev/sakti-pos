# 2026-11-13 — Hotspot Platform: monorepo merge, tenant dashboard, onboarding

Status: DESIGN — §8 (revision) supersedes the portal-hosting parts of §1/§5.

## 8. Revision (2026-11-13): portal UI moves router-hosted (MikroTik hotspot standard)

The guest-facing portal is served BY THE ROUTER from the hotspot `html-directory`
(MikroTik hotspot standard), not from Cloudflare:

```
flash/hotspot/
  login.html     = SPA build (scan → claim → split → credential sheet
                   + native login form for printed credentials)
  alogin.html    = post-login handoff: captures $(username)/$(ip) → redirect
                   ?connected=1&user=$(username)  (device ↔ account binding)
  status.html    = NATIVE: uptime, bytes-in/out, session-time-left, logout
  error.html     = $(error) + retry
  assets/        = SPA bundle (jsqr + form + status views)
```

Why: everything the guest needs pre-auth is reachable without any walled-garden
choreography for the UI itself; the native login form works with printed
credentials even with zero internet; $(username)/$(bytes)/$(session-time-left)
make the "which account is this device using" feature NATIVE; the onboarding
script already uploads files (one step for the whole SPA).

What stays cloud: `/api/v1/split` (claim/split — HMAC-verified, atomic claim in
Turso), dashboard, template picker (generates + re-pushes portal files per
tenant), monitoring. The walled garden therefore only needs to keep
`hotspot.hieka.id` reachable pre-auth — ALREADY live-verified (dynamic FWD list
+ static baseline + public DoH allow-list, working today).

New worker requirement: CORS headers on the public endpoints (the router-hosted
SPA calls `https://hotspot.hieka.id/api/v1/*` cross-origin from
`http://192.168.*.1`). Security note: the split endpoint's defense is the HMAC
signature, not CORS — a permissive `Access-Control-Allow-Origin` here is a
browser-convenience decision, not an exposure.

Build: second build target of the portal SPA — plain static `index.html` entry
renamed `login.html`, API base URL baked to `https://hotspot.hieka.id`, no
prerender. Size budget: must fit hEX lite free flash (~3 MB) — keep the
router-hosted variant lean (jsQR + forms + status views).

Templates: generated per tenant at onboarding (branding baked into the files),
re-pushed on template change (FTP/API upload — same channel as portal HTML).
A live-sessions view per account still comes from the worker REST call; the
native status.html covers the per-device view.

Onboarding script §6 gains one step: upload the built SPA + portal files.

ALL hotspot pages (login/alogin/status/error) share ONE theme: the onboarding
generator emits a standalone `css/theme.css` built from the same Hallmark design
tokens as the SPA, and every native page (`status.html`, `alogin.html`,
`error.html`) is styled with it while splicing RouterOS `$(...)` variables —
no default RouterOS look anywhere. Cloud-hosted fonts are pre-auth-unreachable;
native pages use system-font fallback (or self-hosted font files if the brand
needs them). These generated pages bypass the Solid build entirely (their
`$(...)` vars must survive any bundler).

## Context

The hotspot MVP lives in the separate `umkm-hotspot` repo (Worker: split/tenant/portal-serving,
SolidStart SPA on R2, voucher-core package) and is verified end-to-end on a live RB750
(`warmindo`, LAN 192.168.1.1/24, PPPoE dialled by the router itself, REST via Tunnel.id SSTP,
captive portal with walled garden + default-deny unauth + fasttrack exemption, burst
rate-limit `"6M/20M 40M/90M 3M/6M 32/32 8 2M/4M"`).

Decision: the hotspot is a **UMKM Smart feature, not a standalone product**. It moves into the
`sakti-pos` monorepo so it shares identity, database, deploy pipeline, and brand with the POS.

Targets (owner): (2) tenant dashboard — portal template picker + branding; (3) monitoring —
vouchers claimed, who is online, usage. Tenants = warung owners; identity = delegated to the
existing sakti api auth (email+password AND Google sign-in both already exist there).

## 1. Monorepo merge

Moves into `sakti-pos`:

| From umkm-hotspot | To sakti-pos | Notes |
|---|---|---|
| `apps/api` (hotspot Worker: split/tenant/captive-serving) | `apps/hotspot-api` | separate Worker, stays on `hotspot.hieka.id` |
| `apps/portals` (SolidStart SPA) | `apps/hotspot-portal` | still built to R2 bucket, same upload flow |
| `packages/voucher-core` | `packages/voucher-core` | unchanged contract |
| Turso tables (claims) | sakti api Turso schema (see §3) | pilot rows are dev-test data → fresh start, no row migration |
| `TENANTS_JSON` worker var | DB table (§3) | the manual-edit era ends |

Archived: the `umkm-hotspot` repo stays as-is for reference; no further development.

Unchanged: RouterOS contracts (REST via Tunnel.id SSTP, captive portal files, walled garden,
burst rate-limit scheme), `hotspot.hieka.id` domain, R2 bucket, the split endpoint being public
(HMAC-signed payload, no session).

## 2. Identity: delegate to sakti api auth

The sakti api already runs the UMKM Smart identity: `users` (email), `POST /api/auth/register`
(email+password), `POST /api/auth/login`, `POST /api/auth/google/native` (Google idToken →
find-or-create by email), narvik sessions (opaque tokens, validated server-side), and the
merchant model (`merchants`/`outlets`/`staff`).

Hotspot dashboard = relying party:

```
Owner logs into dashboard
  → sakti api auth/login (email+password) or Google (existing flow)
  → sessionToken (narvik, Bearer)
  → dashboard API calls → hotspot worker validates token by calling
    sakti api auth/session (1 subrequest; short-TTL cache allowed)
  → session.user.email → merchant → hotspot_tenants rows
```

Rules:
- The `users` table IS the UMKM Smart identity (merchant-level, brand-level). Hotspot specifics
  never live in it. Merchants without sakti-pos register in the same identity — the table is not
  "sakti POS users".
- No new credential store in the hotspot worker. No password hashing there. No password reset
  flows (owner resets manually per tenant in phase 1).
- Dashboard routes require a valid session whose merchant owns the tenant. The public
  `/api/v1/split` and tenant-config endpoints stay session-less (HMAC payload / public slug).

Residual risk: DoH-tunneled VPNs through the intentionally-allowed public resolvers
(accepted, decided 2026-11-12); MAC-based auth inheritance (inherent to hotspot).

## 3. Data model (sakti api Turso — plain server-side tables, NOT device-synced)

```sql
hotspot_tenants(
  id, merchant_id → merchants.id,
  slug UNIQUE,               -- portal URL: hotspot.hieka.id/<slug>
  name,                      -- display name ("Warmindo Titik Temu")
  secret,                    -- HMAC secret for voucher payloads (POS integration)
  router_host,               -- gateway IP on the router LAN (e.g. 192.168.1.1) — login URL target
  router_rest_url,           -- tunnel REST endpoint (e.g. http://sin18.tunnel.id:3252)
  api_user, api_password,    -- RouterOS REST credentials (Worker → router)
  template_id,               -- portal template variant (§5)
  branding json,             -- per-tenant overrides (colors, logo, ssid, …)
  status,                    -- provisioning state
  created_at, updated_at
)
hotspot_vouchers(
  id, tenant_id → hotspot_tenants.id,
  payload, sig,              -- signed payload (canonical base64url) + HMAC hex
  tx UNIQUE, dur, max_splits, expires_at, nonce,
  status,                    -- issued / claimed / revoked
  claimed_at, created_at
)
hotspot_accounts(            -- derived child hotspot accounts (audit trail of what the
  id, voucher_id, tenant_id, -- worker pushed to the router via REST)
  username, password, device_hint, created_at
)
```

Worker reads tenant config from the DB at request time (replaces `TENANTS_JSON`).
Voucher issuing (POS/dashboard) = insert `hotspot_vouchers` + sign payload with the tenant
secret. `voucher-core` gains no behavior changes — it is already the shared contract.

## 4. Dashboard (target 2+3)

SolidStart (or plain SPA) served by the hotspot worker under `/dashboard/*` on
`hotspot.hieka.id`, UMKM Smart branding, Hallmark design skill for UI work.

- **Login**: sakti auth (email+password) + Google button.
- **Tenant picker** if the merchant owns several tenants.
- **Template & branding** (target 2): pick a ready-made template variant, edit display name,
  colors/logo, SSID hint. Saves to `hotspot_tenants.template_id` + `branding`. The portal SPA
  reads the public tenant config endpoint and skins itself — see §5.
- **Monitoring** (target 3): vouchers list (status, claimed_at, expiry), active hotspot
  sessions (live: worker calls RouterOS REST `/ip/hotspot/active/print` through the tenant's
  tunnel on demand), bandwidth context (the tenant's configured burst/sustained values),
  simple claim counts over time. Live session data is on-demand only — no background polling
  on this hardware.

## 5. Portal templates (target 2 mechanism)

The portal is ONE SPA with template VARIANTS, not per-tenant builds:

- Public endpoint `GET /api/v1/tenant/:slug/config` (already exists, extend) returns
  `{ name, template_id, branding, ssid }`.
- The SPA holds N ready-made template variants (theme + layout presets, Hallmark-designed);
  `template_id` selects the variant, `branding` overrides colors/name/logo at runtime.
- New tenants = config rows, never new builds. New template = SPA release with a new variant id.

## 6. Onboarding script (per-tenant, generated)

Generated by the platform (admin onboarding form) → tenant-<slug>.rsc + portal HTML files +
generated credentials list. Structure: labelled sections per knob so the core stays auditable.

**Mandatory core (always):**
1. Pre-flight guard: internet reachable (`/ping 1.1.1.1`), RouterOS ≥ 7.25, else abort with
   zero changes written. Auto `/export` backup first.
2. NTP client setup (mandatory — correct clock is required for logs/TLS/session validity).
3. Identity = tenant name (matches `hotspot.hieka.id/<tenant>`).
4. LAN auto-subnet: candidates in order `192.168.1.0/24, 192.168.0.0/24, 192.168.10.0/24,
   192.168.100.0/24, 192.168.88.0/24, then random 192.168.<2-254>.0/24`; skip any candidate
   overlapping the live WAN subnet / existing routes; gateway = .1; DHCP pool .6–254;
   .2–.5 reserved for APs.
5. Captive stack: DNS static FWD entry + dynamic address-list (+ static baseline) for
   `hotspot.hieka.id`; walled garden (hostname + ip accept for portal list + public DoH
   resolvers); NAT force-DNS (udp+tcp 53); hotspot server (`address-pool=none`,
   `login-by=cookie,http-chap,http-pap`, `install-hotspot-queue=yes`); `voucher_user` profile;
   fasttrack exemption for the hotspot subnet; default-deny unauth forward drop + explicit
   accepts (portal list, public DoH resolvers); API user (generated password, group
   read/write/api/rest) + www `available-from` tunnel subnet.
6. Portal files (login/alogin/error) — uploaded as a separate step (files cannot ride a .rsc);
   generated per tenant slug, alogin hands back with `?connected=1`.

**Optional knobs (labelled sections, only emitted when set):**
- `DNS_MODE=doh` — set `use-doh-server=cloudflare-dns.com`, NTP already ensured by core,
  `verify-doh-cert=no` (encrypted, unvalidated — accepted pilot decision).
- `RATE_LIMIT=auto|custom <string>|off` — `auto` = burst scheme scaled from ISP bandwidth
  (burst ≈ 90%, sustained ≈ 20%, threshold ≈ 6%, floor ≈ 4% of plan, burst-time 32s;
  the 100M reference string is the proven instance). `off` = no rate-limit at all; the
  fasttrack exemption is KEPT regardless (stale-session flow leak beats the CPU saving).
- `WG_EXTRA_DOMAINS` — tenant's own domains allowed pre-login (walled garden + dynamic list).
- `ROMON=on|off` — default on with generated secret.

**Manual (never scripted):** WAN/internet setup itself (ISP-specific: PPPoE creds, ONT mode,
VLAN) — documented as the step-1 checklist. Tunnel.id provisioning (external order) — its
credentials are knobs (`TUNNEL_*`) applied by the script.

## 7. Rollout phases

- **A. Monorepo migration** — move code, add tables (`db:push` on sakti api), hotspot worker
  deploy under the sakti pipeline, e2e re-verify (claim → connect → internet) on the live rig.
- **B. Identity + dashboard skeleton** — narvik session gate, tenant data model, merchant →
  tenant linking, dashboard login + tenant picker.
- **C. Template + branding** — config endpoint extension, SPA variants, dashboard editor.
- **D. Monitoring** — vouchers view, on-demand live sessions, usage counters.
- **E. Onboarding generator** — form → .rsc + files + credentials; admin-only in phase 1.

## Open questions

1. Template variant set for v1 (count, look) — needs a Hallmark design pass before C.
2. Monitoring: live-only sessions, or also persist periodic snapshots for graphs? (default:
   live-only, DB stays lean).
3. Multi-AP per tenant (multiple routers per slug) — deferred; one router = one tenant for now.
4. RESOLVED (2026-11-13, shipped in umkm-hotspot bb9a2e8): duplicate tx no longer 409s — the
   signed payload is the entitlement, so the split route returns the SAME derived accounts with
   `already_claimed: true`; the portal saves claimed vouchers to localStorage ("Voucher saya")
   with one-tap re-login. Renewal (extending time) stays a POS-side product decision.

## 9. Portal distribution (final scheme, 2026-11-19)

R2 stores ONLY the shared template bundle — immutable, versioned at the
TEMPLATE level, never per tenant:

```
R2 (static, immutable):
  portal-templates/<templateId>/v<hash>/*    ← login.html + assets + native pages
  portal-templates/<templateId>/v<hash>/manifest.json
  portal-templates/<templateId>/current      ← the only mutable key (version pointer)

API (dynamic, thin):
  POST /api/v1/portal-template/:id/publish   ← zip upload (internal key) → extract → R2
  GET  /portal-file/:template/:version/:path ← R2 proxy, Cache-Control immutable
  GET  /script/:code                         ← .rsc generator (bearer capability)
  GET  /portal-data/:code/config.json        ← {name, slug} from hotspot_tenants
  GET  /portal-data/:code/branding.css       ← accent overrides (renderThemeCss)
```

Why per-tenant versioning was dropped: branding (name/accent) is NEVER baked
into the shared files — login.html fetches config.json + branding.css at
runtime (link tag + client-side wordmark), so the built template is identical
for every tenant and gets versioned/published once per TEMPLATE. Tenants only
hold data rows (template_id, branding, script_code). Update the template →
publish a new version → every warung's next .rsc import picks it up; rollback
= repoint `current`.

Router flow (unchanged mechanics): `/tool fetch url=.../script/<code>` then
`/import` — the .rsc fetches immutable template files (size-verified against
the manifest, edge-cached) + the two per-tenant dynamic files (existence-
checked only). Worker build carries NO portal code — templates live in R2
only (the old inline fixture + per-tenant publish route were removed).
