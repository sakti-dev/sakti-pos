# Sakti POS

Offline-first point-of-sale system for Indonesian UMKM merchants. The product is an Android app (SolidJS + Tauri 2) that keeps selling with no network and syncs to a Cloudflare-hosted backend when connectivity returns. A hotspot voucher product ships from the same monorepo.

## Requirements

- [Bun](https://bun.sh) 1.3.x (`packageManager: bun@1.3.13`)
- Rust + Tauri 2 toolchain and an Android SDK for the POS app
- `adb` and a connected Android device for device builds and log capture

## Getting started

```bash
bun install
bun run typecheck   # green on main
bun run test        # green on main
```

## Workspaces

| Path | Description |
| --- | --- |
| `apps/pos-app` | The POS app: SolidJS + Vite UI, Tauri 2 Rust shell, SQLite via Drizzle, baresync sync |
| `apps/api` | Cloud API: Elysia on Cloudflare Workers, Drizzle + Turso |
| `apps/ai` | POS assistant service: Hono + Mastra on Cloudflare Workers |
| `apps/web` | Public site: SolidStart + Nitro + Tailwind v4 |
| `apps/hotspot-api`, `apps/hotspot-admin`, `apps/hotspot-portal` | Hotspot voucher product |
| `packages/sync-contract` | Paired local/API Drizzle schemas and the baresync contract |
| `packages/api-client`, `packages/hotspot-db`, `packages/voucher-core`, `packages/deploy`, `packages/typescript-config` | Shared client, schema, voucher logic, deploy scripts, tsconfig |

## Common commands

Root scripts wrap turbo or the per-app bash entry points in `apps/*/scripts/`.

```bash
bun run dev            # all dev tasks via turbo
bun run app:dev        # POS app on the connected Android device
bun run api:dev        # apps/api on wrangler
bun run ai:dev         # apps/ai on wrangler
bun run build          # turbo build
bun run lint           # ultracite check (baseline currently red on pre-existing violations)
bun run app:build-apk  # release APK
bun run app:log        # PID-scoped adb logcat capture into logs/app.log
```

Scoped tests run inside the workspace:

```bash
(cd apps/pos-app && bun x vitest run src/lib/qris/__test__/detection.test.ts)
cargo test --manifest-path apps/pos-app/src-tauri/Cargo.toml --lib
```

Schema and sync-contract regeneration:

```bash
bun run migrate:local       # apps/pos-app drizzle generate
bun run migrate:server      # apps/api drizzle generate
bun run generate:sync       # regenerate the baresync contract
bun run generate:sync:check # verify it is up to date
```

## Documentation

- `AGENTS.md` — agent-facing project guide: stack, layout, commands, code standards, logging, git safety.
- `openspec/` — PRD, milestones, specs, database design, documented log prefixes.
- `docs/` — plans and runbooks.
- `logs/capture-adb-logcat.sh` — the standard log capture entry point (`bun run app:log`).
