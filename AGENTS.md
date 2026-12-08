## Project Overview

Sakti POS is an offline-first point-of-sale system for Indonesian UMKM merchants: an Android app (SolidJS + Tauri 2) that keeps selling with no network and syncs to a Cloudflare-hosted backend when connectivity returns. A hotspot voucher product ships from the same monorepo.

- Bun workspaces + Turborepo (`apps/*`, `packages/*`), `packageManager: bun@1.3.13`. Use `bun`, not npm or pnpm.
- Everything is TypeScript. The POS app's native shell is Rust (Tauri 2).
- Android package id is `com.sakti_dev.umkmsmart`; the adb/log workflows below depend on it.
- Product intent, specs, and archived decisions live in `openspec/` (start at `openspec/PRD.md`, `openspec/MILESTONES.md`, `openspec/DATABASE-DESIGN.md`).

## Stack

| Workspace | What it is | Stack |
| --- | --- | --- |
| `apps/pos-app` | The product: offline-first POS for Android tablets | SolidJS + Vite, Tauri 2 (Rust), SQLite via Drizzle, baresync sync, TanStack Solid Query, Kobalte/Corvu UI |
| `apps/api` | Cloud API the app syncs to | Elysia on Cloudflare Workers (Web Standard adapter), Drizzle + Turso/libSQL, vitest + `@cloudflare/vitest-pool-workers` |
| `apps/ai` | Chat/AI service behind the POS assistant | Hono + Mastra on Cloudflare Workers, wrangler |
| `apps/web` | Public site (privacy, terms, landing) | SolidStart (solid-js), Nitro, Tailwind v4 |
| `apps/hotspot-api`, `apps/hotspot-admin`, `apps/hotspot-portal` | Hotspot voucher product | Workers + Vite |
| `packages/api-client` | Typed client for `apps/api` | TypeScript |
| `packages/sync-contract` | Paired local/API Drizzle schemas + baresync contract | TypeScript + Drizzle |
| `packages/hotspot-db`, `packages/voucher-core`, `packages/deploy`, `packages/typescript-config` | Shared schema, voucher logic, deploy scripts, tsconfig | TypeScript |

## Repository Layout

- `apps/pos-app/src/{pages,components,lib,db,routes.tsx}` — routes per feature folder (`pages/<feature>/`), reusable UI in `components/`, utilities and domain helpers in `lib/` (money, logger, formatting), local-schema access in `db/`.
- `apps/pos-app/src-tauri/` — Rust shell, Tauri plugins, android project. Build outputs and `target/` are gitignored.
- `apps/api/src/<domain>/{routes.ts,...}` plus `__test__/` beside each domain; `db/` holds Drizzle schema and client.
- `packages/sync-contract/src/{local,api}-*-schema.ts` — the four schema files baresync pairs; never hand-edit generated artifacts.
- `openspec/` — specs, changes, PRD, log-prefix docs. `docs/` — plans and runbooks. `logs/` — adb capture scripts and captures. `vendor/` — vendored baresync. `apps/*/scripts/` — bash entry points used by root `package.json` scripts.

## Commands

Run everything from the repo root with `bun`.

```bash
bun run typecheck                 # turbo tsc --noEmit across workspaces (the gate that must stay green)
bun run test                      # turbo vitest run across workspaces (green on main)
bun run lint                      # turbo ultracite check — NOTE: baseline is red on pre-existing
                                  # formatting violations (e.g. packages/hotspot-db/package.json,
                                  # apps/ai/docs/message-flow.html). Check the file list before blaming your change.
bun run build                     # turbo build (vite apps + tsc packages)
```

Scoped work (prefer these over full-repo runs). Vitest must run from inside the workspace, with a path relative to it — there is no root vitest config, so `vitest run apps/pos-app/...` from the root resolves the wrong environment and fails:

```bash
(cd apps/pos-app && bun x vitest run src/lib/qris/__test__/detection.test.ts)
(cd apps/api && bun x vitest run src/registers/__test__/routes.test.ts)
cargo test --manifest-path apps/pos-app/src-tauri/Cargo.toml --lib
```

Dev loops and hardware:

```bash
bun run app:dev        # POS app: Vite + Tauri on the connected Android device
bun run app:dev:cloud  # same, pointed at the hosted API
bun run api:dev        # apps/api on wrangler
bun run ai:dev         # apps/ai on wrangler
bun run dev            # turbo, all dev tasks at once
bun run app:build-apk  # release APK
bun run app:log        # PID-scoped adb logcat capture into logs/app.log
```

Schema and contract changes:

```bash
bun run migrate:local          # apps/pos-app drizzle-kit generate
bun run migrate:server         # apps/api drizzle-kit generate
bun run generate:sync          # packages/sync-contract baresync generate
bun run generate:sync:check    # verify the sync contract is up to date
```

Git workflow: `main` is the working branch, pre-commit runs `bun run test` and lint-staged runs `bun x ultracite fix`. Never bypass hooks with `--no-verify`.

## Workflow Skills

Per-phase skill routing for Plan / Specify / Build / Verify Missions. Load the listed skill before starting work in that phase.

| Phase | Skills to load |
| --- | --- |
| Plan | none — discovery and PRD work needs no skill in this repo |
| Specify | `brainstorming`, `openspec-explore`, `openspec-propose` |
| Build | `test-driven-development` |
| Verify | `openspec-verify-change`, `verification-before-completion` |

What each one is for:

- `brainstorming` (Specify) — explore intent and requirements before design work starts.
- `openspec-explore` (Specify) — thinking partner for investigating a problem and clarifying requirements against the existing specs.
- `openspec-propose` (Specify) — produce a complete change proposal (design, specs, tasks) in one step.
- `test-driven-development` (Build) — write the failing test first, then the implementation.
- `openspec-verify-change` (Verify) — check a finished change against its OpenSpec artifacts before archiving.
- `verification-before-completion` (Verify) — run the commands and read the output before claiming anything is done.

Guided discovery interview is **off**. If a Plan Mission later needs one, the installed options are `openspec-explore` and `brainstorming`; `$grill-with-docs` and `$grilling` are not installed in this environment.

Installed but not selected — reach for these when a task clearly calls for them: `openspec-new-change`, `openspec-continue-change`, `openspec-ff-change`, `openspec-apply-change`, `openspec-sync-specs`, `openspec-archive-change`, `systematic-debugging`, `executing-plans`, `subagent-driven-development`, `using-git-worktrees`, `ultracite`, `impeccable`, `frontend-design`, `solidjs-v2`, `solidjs-v2-reviewer`, `baresync`, `database-design`, `mastra`, `requesting-code-review`, `receiving-code-review`, `finishing-a-development-branch`, `changelog-generator`.

## Code Standards

- Use Ultracite/Biome for formatting and linting:
  - `bun x ultracite check`
  - `bun x ultracite fix`
  - `bun x ultracite doctor`
- Write accessible, performant, type-safe, maintainable code. Prefer clear, explicit logic over clever shortcuts.
- TypeScript: prefer `unknown` over `any`, type narrowing over assertions, `const` by default, top-level regex literals, specific imports, and `for...of` over `.forEach()`.
- Async: use `async`/`await`, handle errors intentionally, and do not use async Promise executors.
- UI: use semantic HTML, stable keys, correct hook usage, and Solid conventions (`class`, `for`).
- Keep functions focused, extract complex conditions, prefer early returns, and avoid unrelated refactors.
- Money & Minor Units (`apps/pos-app`): DB `*MinorUnits` columns store integer sen (`Rupiah × 100`). Never multiply or divide by `100` inline; always use `rupiahToMinorUnits`, `minorUnitsToRupiah`, and `formatRupiahMinor` from `~/lib/utils` (`apps/pos-app/src/lib/utils/money.ts`).

## Logging And Debugging

- Do not leave raw `console.log`, `debugger`, or `alert` in production code.
- Do not delete operational logs just to satisfy web-style production habits. Sakti POS is an offline-first Android hardware app; `info`, `warn`, and `error` logs are support evidence.
- TypeScript logs must use `apps/pos-app/src/lib/logger.ts`.
- Rust logs should use the `log` crate routed through `tauri-plugin-log`; use the project Rust helper/macro when available.
- Use stable `[ORIGIN] [DOMAIN:ACTION]` prefixes and include matching `adb logcat` commands when adding investigation logs.
- Before suggesting log filters or investigation commands, read `openspec/APP-LOGGING-DOCS.md` so the prefixes match the documented app logs for the issue being investigated.
- Prefer PID-scoped logcat for app debugging. The useful boundary is the app process, not Android tags; JS logs often appear under a blank tag and Rust logs may appear under module tags, so grep the structured message prefix.
- For Android log investigations, use `logs/capture-adb-logcat.sh` by default. It clears `adb logcat` first and writes the filtered capture to `logs/app.log`.
- When a fix or feature implementation is finished, it is MANDATORY to update `LOG_FILTER` in `logs/capture-adb-logcat.sh` for that exact path before handing the change to the user for testing.
- The goal is always to make the next user log capture useful for the code that was just changed, so the user can send back `logs/app.log` and the next agent can continue from real evidence.
- Treat `LOG_EXCLUDE` as baseline noise unless the user explicitly asks to extend it.
- Use two standard patterns:
  - Normal app investigation: `PID="$(adb shell pidof -s com.sakti_dev.umkmsmart | tr -d '\r')" && adb logcat -v brief --pid="$PID" | grep --line-buffered -iE '\[(JS|RUST)\] \[(PHOTO|ASSET|SYNC|DB|UI|PRINTER|AUTH|POS|SETTINGS):|pending_asset_preview|enqueue_asset_processing|product_image_link|resolve_cached_image'`
  - Crash or native investigation: add `AndroidRuntime|libc|fatal|exception|crash` to the same PID-scoped command.
- When implementing a feature or fix that adds a new log prefix, update `openspec/APP-LOGGING-DOCS.md` in the same change so future investigations can find it.
- Current prefix taxonomy: `openspec/APP-LOGGING-DOCS.md`.
- Throw descriptive `Error` objects, do not catch only to rethrow, and prefer early returns over nested error handling.

## Git Safety

- **NEVER use `git checkout HEAD --`, `git restore`, `git reset --hard`, or `git clean` to "fix" a failed operation.** If a remote is unreachable, an auth token is missing, or a command fails — stop and ask. These commands destroy uncommitted work irreversibly.
- **Uncommitted changes are sacred.** Staged, unstaged, or untracked — they must survive every operation. If a command fails, the fix is never to nuke the working tree.
- **Before any destructive git operation**, verify no uncommitted changes would be lost. If there are any, preserve them first (stash, copy, or move — never discard).
- **Default to the safest approach.** To undo recent work, edit the files back — do not reach for `git revert`, `git reset`, `git checkout --`, or any git history command. Treat the working tree as the source of truth and use the edit tools to change it directly. Git operations that rewrite or traverse history are the absolute last resort, never the first.

## Verification Definition Of Done

When completing a feature, bug fix, or refactor, include a concise Verification Guide with:

- Manual UI steps: exact screens and actions to exercise the change.
- Log checks: exact `adb logcat` or `grep` commands for relevant `[DOMAIN:ACTION]` prefixes from `openspec/DOCUMENTED-LOG-PREFIX.md`.
- State/database checks: SQLite, Turso, or MCP commands when state changes.
- Automated tests: specific scoped `bun x vitest run <path relative to the workspace>` run from inside apps/api, apps/ai, or apps/pos-app (vitest everywhere since the API/AI runner migration), `cargo test`, or other commands for touched behavior.
- Edge cases: one or two realistic production failure modes and how to simulate them locally.

Useful command examples:

```bash
PID="$(adb shell pidof -s com.sakti_dev.umkmsmart | tr -d '\r')" && adb logcat -v brief --pid="$PID" | grep --line-buffered -iE '\[(JS|RUST)\] \[(PHOTO|ASSET|SYNC|DB|UI|PRINTER|AUTH|POS|SETTINGS):|pending_asset_preview|enqueue_asset_processing|product_image_link|resolve_cached_image'
PID="$(adb shell pidof -s com.sakti_dev.umkmsmart | tr -d '\r')" && adb logcat -v brief --pid="$PID" | grep --line-buffered -iE '\[(JS|RUST)\] \[(PHOTO|ASSET|SYNC|DB|UI|PRINTER|AUTH|POS|SETTINGS):|AndroidRuntime|libc|fatal|exception|crash|pending_asset_preview|enqueue_asset_processing|product_image_link|resolve_cached_image'
adb logcat -c && adb logcat -v color "*:E"
(cd apps/api && bun x vitest run src/registers/__test__/routes.test.ts)
cargo test --manifest-path apps/pos-app/src-tauri/Cargo.toml --lib
```

Biome/Ultracite handle formatting. Human review should focus on business correctness, naming, architecture, edge cases, UX/accessibility/performance, and useful documentation.

<!-- CODEGRAPH_START -->
## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->
