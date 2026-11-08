# add-ai-assistant — HANDOFF

Uncommitted-tree state as of this session. Read this before continuing the change.

## What shipped (uncommitted)

- **Server (apps/ai)**: GLM-driven pipeline (D3 v2) — guard → GLM + `request_data` tool → streamed
  synthesis. Hybrid SSE wire protocol: `phase` / `thinking-delta` / `tool(running|done, rows)` /
  `delta` / `done` / `error`. Guard (`src/decision/guard.ts`, 4 atomic hazards, fail-open),
  follow-up recall (`src/chat/recent-turns.ts`), confidence floor REMOVED (snap session state
  carries across sequential calls), atomic `clear_intent` + reworded `sufficient`.
- **Live smoke**: `bun run scripts/live-smoke.ts` (apps/ai) — full chain through real workers:
  device-token handshake via API authorize, 3 asserted turns (data question / follow-up /
  jailbreak refusal). PASSED with real data. See skill `sakti-pos-development` →
  `references/ai-live-smoke.md` for env prereqs (NODE_EXTRA_CA_CERTS on NixOS, .dev.vars turso
  URLs) and pitfalls.
- **Client (apps/pos-app)** — Group 6 complete:
  - `src/lib/ai/` — `sse.ts` (SSE parser + fetch transport, `VITE_AI_URL` env, default
    `http://192.168.1.2:3002`), `store.ts` (pure event→parts reducer: thinking/tool/text),
    `cache.ts` (localStorage `ai:thread/<id>`, last 20 DONE turns, never synced),
    `client.ts` (`sendAiMessage` orchestrator: offline fast-fail, progressive snapshots,
    caches only done turns; `newAiThreadId()`).
  - `src/pages/assistant/` — SubPageShell page (`/assistant`, backHref `/`, title "Asisten AI"),
    coding-agent rendering ported from sakti-code: thinking step (collapsible, Bahasa
    "Sedang berpikir…"), collapsed tool row ("Mengambil data toko…"), streaming markdown via
    `@velomark/*` (styles imported in `styles/index.css`; mermaid plugin dropped).
  - Route: `routes.tsx` + `shell-config.ts` FLOW_ROUTES; role gate in `lib/auth/roles.ts` —
    owner+manager ONLY (user decision; kasir denied, deny-fallback `/transactions/cash-register`
    stays open to all roles). Home entry: MenuNav "Kelola bisnis" group, `SparklesIcon`
    (new asset `src/assets/sparkles.svg`).
  - Logging: `[JS] [AI:*]` family (SEND / SEND_BLOCKED_OFFLINE / SEND_FAILED / CHAT_HTTP_ERROR /
    CHAT_STREAM_DONE / ASSISTANT_OPENED / ASSISTANT_SEND / CACHE_WRITE_FAILED) — documented in
    `openspec/DOCUMENTED-LOG-PREFIX.md`; LOG_FILTER already matches (`AI):` in the alternation).

## Verified test counts

- apps/ai: `bun test` 86 pass / 0 fail; live smoke PASSED (real GLM + real DB).
- apps/pos-app: `bunx vitest run` 47 files / 388 tests green; `bunx tsc --noEmit` clean;
  `ultracite check` clean on all touched files. New tests: sse(8) store(7) cache(5) client(7)
  page(6) roles(+2) shell-config(+1).

## Gotchas learned this group

- workerd on NixOS needs `NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt` or every
  HTTPS fetch (z.ai, SubQ) dies with "TLS peer's certificate is not trusted".
- `INSERT OR IGNORE` dev seeds silently drop rows missing `sync_updated_at` (NOT NULL) —
  symptoms: tools report zeros.
- The smoke script must slice `SMOKE_TOKEN=` off the credentials line (was sending the literal
  line as bearer → 401).
- `phase`/`tool` events reach the SSE wire only because the pipeline yields them as ChatEvents;
  the route's `events.onPhase/onTool` sinks are logging-only.

## Recipes tool + `filter` param (post-group-6 addition)

- New `recipes` tool (`apps/ai/src/tools/recipes.ts`): saved cooking batch plans from
  `cooking_recipes`, ids resolved to names (JOIN ingredients/products) — GLM answers with
  names, never ids. Merchant-scoped, soft-delete excluded, unparseable payload degrades to
  empty bahan/produk.
- `filter` param REPLACED `productName` on request_data (legacy shape cut, not stacked):
  generic keyword, each tool matches it against its natural name column. Matching is
  token-AND LIKE (every whitespace token must appear, order-free — "ayam goreng" hits
  "Ayam Bawang Putih Goreng"); zero hits fall back to ALL rows. product_sales uses the
  same tokenizer (`tokenizeFilter` in recipes.ts).
- Router: +1 atomic boolean `need_recipes` ("saved cooking recipes or batch plans?").
- FTS (dual-mode, `FTS_MODE` env on the AI worker): the two engines reject each other's
  FTS (probed — local sqld: FTS5 ✅ / `USING fts` SQL_PARSE_ERROR; Turso cloud per COMPAT.md:
  FTS5 ❌ / `USING fts` ✅). So `FTS_MODE=fts5` (local default) vs `FTS_MODE=turso` (cloud
  wrangler vars) picks the dialect; a wrong value degrades to LIKE, never breaks.
  - Schema lifecycle via `apps/ai/scripts/ensure-fts.ts` (idempotent, never throws), called
    by `apps/ai/scripts/dev` each boot. Local: external-content virtual table `recipes_fts`
    + 3 sync triggers + `VALUES('rebuild')` backfill. Cloud: one-time
    `CREATE INDEX ... USING fts (name)` — run ensure once at deploy with cloud creds
    (AI token stays read-only; index is engine-maintained).
  - Tool query path: FTS match (joins back to cooking_recipes with merchant + deleted_at
    filters — the index holds ALL merchants and keeps soft-deleted names) → LIKE
    token-AND → fetch-all. Each tier only on empty; every failure degrades, never breaks.
  - GOTCHA (probed): NEVER backfill FTS5 external-content tables with manual
    `INSERT INTO recipes_fts ... SELECT` — it corrupts (`SQLITE_CORRUPT`) on the next
    'delete' protocol call. Only the official `VALUES('rebuild')` is safe.
- Verified: 102/102 bun test (17 files), tsc clean, eval-request 6/6 LIVE, ensure-fts
  verified against the real business DB (real recipe indexed, MATCH hit).

## Test runner migration (bun test → vitest, this session)

- apps/api + apps/ai now run on **vitest** (`bunx vitest run` per package / `turbo run test`).
  Migration was mechanical: `from "bun:test"` → `from "vitest"` (39 files), vitest.config.ts per
  package (tsconfig path aliases for `@sync-contract/*`), test scripts swapped, zero Bun-runtime
  API dependencies in either package. pos-app was already vitest — the whole repo is now
  single-runner.
- Why: bun's vi shim wipes mock IMPLEMENTATIONS on `clearAllMocks` (vitest keeps them), mangles
  console output, and caused hours of false-negative debugging on the authorize route tests.
- apps/api/vitest.config.ts + apps/ai/vitest.config.ts carry the tsconfig path aliases; the AI
  one maps `@sync-contract/generated` → `packages/sync-contract/generated` (NOT src/generated).
- AGENTS.md verification commands updated (`vitest run <path>` instead of `bun test <path>`).

## Per-user thread identity (this session, after the units fix)

- The client derives its ONE thread id from server identity — never random, never
  stored: `threadId = ai-thread-<principalId>` where `principalId` is returned by
  the authorize endpoint (staffId for staff-bound devices; the merchant's single
  owner userId for register-only devices; session userId for cloud logins).
- AI worker exposes `GET /v1/me` (same authorize) returning `{principalId, role,
  merchantId}`; principalId is REQUIRED in the authorize response (worker 502s
  if absent — a merchant fallback would silently share owner/manager threads).
- Client flow: assistant page fetches /v1/me on mount → derives id → loads
  cached thread; identity failure shows a retry banner; offline skips identity
  and shows the offline banner (identity refetched when back online).
- Old client cache keys (`ai:thread/<random>`) are orphaned — harmless dev data.
- Verified: pos-app ai tests 39 + page 39 all green, tsc clean; api 142 + ai 103
  vitest green; server AI chat history wiped (mastra_messages/threads/OM) for a
  fresh brine re-test.

## Streaming state rework (ported from sakti-code's session store)

The first UI pass replaced the whole turns array on every SSE event
(immutable reducer snapshots) — every token remounted the timeline:
Markdown animation replayed and the thinking accordion could not stay
open while streaming. Reworked to sakti-code's store pattern:

- `lib/ai/chat-store.ts` — `createStore` + in-place `produce` mutations;
  part object references stay STABLE across tokens (tested: reference
  stability tests assert the same object identity after deltas).
- `lib/ai/token-batcher.ts` — microtask-batches text/thinking deltas so a
  long answer runs ONE store mutation per key per tick, not per token.
- `lib/ai/client.ts` — `createAiChatSession()` = store + send loop driven
  by SSE events; the old `sendAiMessage`/`applyAiEvent` snapshot API is
  deleted (legacy path cut, no migration branch).
- Page renders parts in wire order (thinking -> tool -> text) via keyed
  Matches; `ThinkingStep`/`ToolRow` read `part.isStreaming` straight off
  the store proxy, so `userToggled` survives streaming — the accordion
  now works DURING streaming.
- Cache shape: `CachedTurn` = AiTurn minus runtime id; hydration
  reconciles into the store.

## Virtualized timeline (ported from sakti-code, this session)

- `lib/utils/create-virtual-list.ts` — ported VERBATIM from sakti-code's
  `apps/desktop/src/lib/utils/create-virtual-list.ts` (windowed rendering,
  binary-search visible range, ResizeObserver size correction, intent-aware
  follow-to-bottom with 150px threshold). One documented deviation: when the
  viewport has zero height (jsdom / pre-layout) ALL items render instead of
  none, so content is never blank.
- `lib/ai/estimate-turn-height.ts` — ported from sakti-code's
  estimate-turn-height using `@chenglou/pretext` (installed) with constants
  matched to the assistant page CSS; `measureText` degrades to a char-width
  fallback when no canvas is available (jsdom throws otherwise — that throw
  was briefly misread as an identity failure).
- Assistant thread container is now a virtual timeline: spacer div sized by
  `totalHeight`, absolutely positioned items keyed by turn id, per-item
  ResizeObserver observation, `scrollToBottom()` on open.
- `lib/ai/create-follow-scroll.ts` — box-level follow (kept) pins the
  thinking content box to the newest reasoning text while streaming, only
  while the user is near the box bottom; guards `typeof el.scrollTo ===
  "function"` (jsdom lacks it — an unguarded throw was failing streamed
  turns with "el.scrollTo is not a function").

## Remaining

- Group 7: integration pass + on-device E2E + handoff verification. On device: rebuild APK,
  set `VITE_AI_URL` to the dev machine's LAN IP:3002, sign in as owner/supervisor.
