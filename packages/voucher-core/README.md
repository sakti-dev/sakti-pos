# @repo/voucher-core

Isomorphic voucher payload codec + HMAC signing/verification.

Consumers:

- `apps/api` (Cloudflare Worker) — verifies claim requests
- `apps/portals` — decodes payloads for the claim UI
- Sakti POS — signs payloads for receipt QRs (can consume this package via npm once published)

Internal package (consumed from source by bundlers). When we publish it for third-party custom portals, add a build step (`tsc -p tsconfig.build.json`) and point `exports` at `dist` via `publishConfig`.
