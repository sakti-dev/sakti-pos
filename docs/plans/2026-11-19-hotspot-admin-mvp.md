# 2026-11-19 — Hotspot Admin MVP (platform UI)

Status: EXECUTING — user mandate "email password + oauth, list tenant, wizard onboarding; NO voucher generator".

## Architecture (decided — follows existing design + patterns, not new)

- **Identity delegation to sakti** (design §monorepo): the admin dashboard does NOT own credentials. Login proxies to the sakti API worker (`umkm-smart.hieka.id/api/v1/auth/*` — register / login / google/native), which stays the ONLY credential authority (PBKDF2 + Narvik sessions + Google JWKS live there).
- **Authz delegation** clones the proven apps/ai pattern: hotspot-api forwards the bearer to `POST /api/v1/ai/authorize` with `x-internal-key: INTERNAL_KEY` → `{merchantId, role, principalId, ...}`. Gate: `role === "owner"`.
- **Same-origin admin SPA** at `hotspot.hieka.id/admin/` (wrangler static assets, hash routing — no server fallback needed). Zero CORS.
- **Tenant scoping**: `hotspot_tenants.merchant_id` must equal the authorize `merchantId`. The seeded `pilot` merchant row is invisible until adopted (re-seed with HOTSPOT_MERCHANT_ID = the real merchant).
- **Google**: GIS (Sign in with Google) button in the SPA → `id_token` → proxy → `/api/v1/auth/google/native`. No redirect URI, no client secret. REQUIRES user to add `https://hotspot.hieka.id` as authorized JS origin for the existing GOOGLE_CLIENT_ID in the Google Cloud console.

## Tasks

1. [x] contract audit — auth routes read byte-exact; authorize endpoint live-verified pattern (apps/ai); apps/api URL = umkm-smart.hieka.id (route umkm-smart.hieka.id/api/*).
2. hotspot-api admin routes: `/admin/api/auth/{login,register,google}` (proxy), `/admin/api/me` (authorize), `/admin/api/tenants` (list scoped, create → script_code + knobs config, PATCH :slug → update config; scriptUrl = {publicBaseUrl}/script/{code} — URL STABLE across knob edits).
3. Admin SPA `apps/hotspot-admin` (vite + solid, base /admin/): Login, Tenants, Wizard (INPUT-ONLY form while authoring — result screen only after submit: URL + QR + copy). Tenant detail = same wizard prefilled (edit → PATCH).
4. wrangler.jsonc: assets binding (run_worker_first /admin/api/*), vars API_URL + GOOGLE_CLIENT_ID; deploy.ts: hotspot gets INTERNAL_KEY secret + those vars; .dev.vars gets same keys.
5. vitest for every new route core (mock delegate fetch); tsc clean; battery scoped to hotspot trees.
6. Deploy + live verification (401 gates, static /admin/, proxy passthrough shape). User action: Google console origin + first real login.

## Non-goals (this change)

- Voucher generator UI (user deferred), tenant adoption flow for orphan rows (re-seed instead), multi-operator RBAC (owner-only gate is the MVP), server-side session revocation UI (logout = client token drop; sakti cookie logout can't flow through the proxy).
