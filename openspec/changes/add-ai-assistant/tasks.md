# Tasks

## 1. API authorize route (`apps/api`)

- [x] 1.1 Add `POST /api/ai/authorize` route: accepts device/session bearer token + internal shared-secret header, resolves via existing device/service lookup, returns `{merchantId, outletId?, role, staffId}` or 401/403; verify with new tests in `apps/api/src/ai/__test__/` (valid token, revoked token, missing internal secret, kasir role passthrough) run via `bun test apps/api/src/ai`
- [x] 1.2 Add the internal-secret binding to `apps/api` config and the AI worker counterpart as Worker secrets (no values in repo); verify `wrangler dev` boots and the route 401s without the header
- [x] 1.3 Regenerate/extend API contract types if the project's contract snapshot process covers routes (check `packages/sync-contract/generated/` flow); verify `bun run typecheck` passes in `apps/api`

## 2. `apps/ai` service scaffold

- [x] 2.1 Create `apps/ai` workspace package (Hono, `@mastra/core`, `@mastra/libsql`, `zai` model via model router with `ZHIPU_API_KEY`, `SUBQ_API_KEY`; TypeScript ES2022 config; wrangler config for standalone deploy); verify `bun install` at root and `bun run typecheck` covers the new app
- [x] 2.2 Implement the authorize handshake middleware: forwards incoming bearer token to `POST /api/ai/authorize` with the internal secret, caches nothing in v1, rejects on 401/403/network failure; verify with unit tests mocking the API (success, 401, timeout)
- [x] 2.3 Implement the role gate (owner/supervisor allowed; deny-by-default) before any model construction; verify with unit tests for each role including an unknown role string
- [x] 2.4 Stand up the GLM synthesis `Agent` on `zai/glm-5.3-flash` with synthesis instructions (Bahasa Indonesia output, id-ID Rupiah formatting from integer minor units, cite-the-tool rule, never-invent rule — no tools registered on this agent); verify a scripted `agent.generate` smoke call locally against the real API key and that instructions forbid raw `minor_units` leaking to users

## 3. Snap adapter and router classifier

- [x] 3.1 Implement the SubQ Snap `DecisionModelV4` adapter (`doDecide` POST to `/v1/systemone`, `noul`→boolean answer mapping, refusal + error mapping, `supportedQuestionTypes: ['choice','score','boolean']`), modeled on `@ai-sdk/typesafe-ai`'s provider source; verify with unit tests mocking fetch (success shape, `detail` error shape, non-JSON failure) and one live smoke decide call against the real key
- [x] 3.2 Construct the `Classifier` (`@mastra/core/classifier`) on the snap adapter with the router question set: per-tool booleans (`need_sales_summary`, `need_top_products`, `need_low_stock`, `need_shift_cash`, `need_wallets`), `period` choice, `sufficient` boolean; verify with unit tests that answers parse, a refusal yields `{type:'refusal'}` handling, and an unsupported answer validates-or-rejects per Mastra contract
- [x] 3.3 Add router logging (`[AI:CHAT:ROUTER]` per round: answers, confidence, period — no message content); verify log lines appear and contain no chat text

## 4. Read-only tools and the loop

- [x] 4.1 Create the shared tool-context module: closes over handshake `{merchantId, outletId?, role}`; drizzle client read-only connection to Turso; helper asserting merchant scope + `deleted_at IS NULL`; verify with unit tests that the scoping helper injects the correct predicates
- [x] 4.2 Implement `sales_summary` tool (orders in period: count, revenue by payment_method, tax/service totals — `orders` table); verify with tests against a fixture DB containing two merchants that only the scoped merchant's rows are summed
- [x] 4.3 Implement `top_products` tool (`order_items` joined `orders`, grouped by product_name, period + limit params); verify grouping correctness and cross-merchant exclusion with fixture tests
- [x] 4.4 Implement `low_stock` tool (`inventory_stocks` where `on_hand_qty <= low_stock_threshold`, outlet-scoped); verify threshold edge cases (mirrors POS `isLowStock`: equality included, threshold 0 alerts when empty — schema column is NOT NULL DEFAULT 0)
- [x] 4.5 Implement `shift_cash_history` tool (`cash_shifts`: initial float, expected, actual, difference by period) and `wallet_balances` tool (`wallets` + latest `wallet_transactions` per wallet); verify soft-deleted shifts/wallets are excluded
- [x] 4.6 Implement the classify→execute→sufficiency loop in the route handler: per-round `decide()`, deterministic tool pick (skip already-run, per-tool booleans), result accumulation into compact state, guardrails (MAX_ROUNDS=3 cap, oscillation kill, empty-result-is-data, confidence floor 0.6) and the fallback path (cap-exceeded-insufficient or round-1 low confidence → GLM agent-with-tools slow path); verify with unit tests: single-round question, two-round chain (sales → top products), cap exit synthesizes from partial data, oscillation exits, fallback triggers
- [x] 4.7 Add tool logging (`[AI:CHAT:TOOL]` duration + tool name + scoped ids, no message content); verify logs appear in local dev run and contain no chat text

## 5. Chat transport (`apps/ai`)

- [x] 5.1 Create the AI chat store: `@mastra/libsql` LibSQLStore pointed at the dedicated AI Turso DB (`AI_TURSO_DATABASE_URL`/`AI_TURSO_AUTH_TOKEN` secrets) + `@mastra/memory` Memory with `observationalMemory: { model: "zai-coding-plan/glm-5.3-flash" }`, attached to the synthesis agent; verify with a unit test that Memory constructs with OM enabled and storage resolves from env
- [x] 5.2 Implement the SSE chat route: accepts `{threadId, message}` (client sends ONLY the new message — OM requirement), runs the loop then streams synthesis text deltas + terminal event (`{type:'delta'|'done'|'error'}`), synthesis with `memory: { thread: threadId, resource: merchantId }`; verify with an integration test using stubbed classifier + model that SSE framing, follow-up context within a thread, and terminal error events all behave
- [x] 5.3 Implement upstream-failure handling: snap or model error mid-loop/mid-stream emits a terminal error event (not silent truncation); verify by injecting provider failures in tests
- [x] 5.4 Add `bun run dev`/`deploy` scripts and CORS for the POS app origin; verify a local end-to-end call from a curl client streams a real answer and follow-up in one thread (in-process route E2E covers SSE framing + handshake + CORS; live curl against `ai:dev` verifies transport + structured handshake logging end to end — full streaming curl pending apps/api local start, currently broken by a pre-existing elysia beta.19 × @elysia/cors mismatch unrelated to this change)

## 6. POS client (`apps/pos-app`)

- [ ] 6.1 Add the "Asisten AI" route to `routes.tsx` and `canAccessRoute` allowlists for owner+supervisor only, ensuring the route and its back destination are inside the allowed set (repo rule: gate destinations must be legal); verify with existing router-gate test patterns that kasir gets denied and owner/supervisor pass
- [ ] 6.2 Build the chat page: message list, streaming renderer, send box, thread continuity within session, retryable error state, and the offline/"butuh internet" state; follow vitest mock discipline (mock the SSE boundary module in every test file for the page, include failing-path tests); verify `bun run test` in `apps/pos-app` passes
- [ ] 6.3 Implement the localStorage answer cache (`ai:` namespace, last N answers, never a synced table) with offline readback; verify cache round-trip and that Airplane-mode simulation shows cached answers + disabled send
- [ ] 6.4 Add `[AI:CHAT:CLIENT]` logging via `src/lib/logger.ts` (send/receive/failure, no message content); update `LOG_FILTER` in `logs/capture-adb-logcat.sh` for the new AI path and add the `[AI:CHAT]` family (HANDSHAKE/ROUTER/TOOL/MODEL/CLIENT) to `openspec/APP-LOGGING-DOCS.md` in the same change; verify the documented logcat command matches a dev build's output
- [ ] 6.5 Ensure non-interference: no assistant import/poll on app start or any sales flow; verify by grepping startup modules for the AI page import and by the existing home-shell tests passing untouched

## 7. Integration & verification

- [ ] 7.1 Full-suite green: `bun run test`, `bun run lint` (ultracite), `bun run typecheck` at repo root; fix any cross-package fallout
- [ ] 7.2 On-device E2E (manual, per Verification Guide): owner tablet — open Asisten AI, ask "penjualan hari ini?" (single-round), "kenapa penjualan turun?" (multi-round chain), "stok apa yang mau habis?"; capture `logs/app.log` with the updated LOG_FILTER and confirm `[AI:CHAT:ROUTER]`/`[AI:CHAT:TOOL]` entries; kasir device confirms the page is unreachable
- [ ] 7.3 Offline E2E: enable airplane mode, verify "butuh internet" state + cached answers readable, sale flow completes normally; restore network, verify retry works
- [ ] 7.4 Write HANDOFF.md for this change (state, test counts, secrets that must be set before deploy — `ZHIPU_API_KEY`, `SUBQ_API_KEY`, internal secret — snap-vs-jev swap note, on-device checklist) before handing to the user
