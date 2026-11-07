# Design

## Context

`apps/api` is an Elysia worker on Cloudflare backed by Turso; every business table mirrors to the device via baresync, but the server DB is the authoritative merchant-wide copy — the right place for an analytics assistant to read. Device tokens (`sakti_dev_…`, SHA-256 hashed in the API's `devices` table) are the only credential a device holds, and roles (owner/supervisor/kasir) plus `staff.outletId` already define the permission model. Mastra (verified against current docs and the cloned `mastra-ai/mastra` source) supports Cloudflare as a runtime; `zai/glm-5.3-flash` is a first-class entry in its model router (`ZHIPU_API_KEY`); SubQ Snap (`subq-snap-1.1`, public preview) serves typed decisions over a non-OpenAI-compatible Decisions API at ~$0.04/1M input, output free. Reference clones live in `~/.hermes/cache/scratch/refs/` (`mastra/`, `typesafe-sdk-js/`).

## Goals / Non-Goals

**Goals**
- New `apps/ai` Hono + Mastra worker: streaming chat built on a **classify→execute→sufficiency loop** (D3) with read-only drizzle tools, thread memory, and a GLM synthesis step.
- Trust boundary: one credential authority (`apps/api`), tenancy never model-supplied.
- POS client page that fails gracefully offline and never touches sales-critical flows.

**Non-Goals**
- Write actions through the assistant (designed-for-later: Mastra human-in-the-loop → confirm card → existing API endpoints, never direct DB writes).
- Mastra workflows (`createWorkflow`/`.dountil()`) and the harness suite (durable agents, Goals, Schedules, AgentController) — see D8 for why, and the durable-agent upgrade path kept open.
- Per-merchant cost cap enforcement (designed now, enforced later).
- Kasir-facing assistant.

## Decisions

### D1: Separate `apps/ai` service, not routes inside `apps/api`
**Choice:** Standalone Hono + Mastra worker. **Why:** the AI worker's dependencies (`@mastra/core`, `@mastra/libsql`, AI SDK) are heavy and fast-moving; keeping them out of the API keeps the sales-critical worker's cold-start and dependency surface stable, and lets the AI worker deploy/rollback independently. **Alternative rejected:** Mastra inside `apps/api` — fewer moving parts, but couples deploy cadence and bundle size of the payment-critical path to an experimental feature. Hono is chosen over Elysia for the AI service because Mastra's deployment path documents Hono as its native server base; the API keeps Elysia unchanged.

### D2: Token-trust handshake instead of sharing the devices table
**Choice:** `apps/ai` calls a new `POST /api/ai/authorize` on `apps/api` with the incoming bearer token; the API (the only holder of the hash table) responds `{merchantId, outletId?, role, staffId}` or 401. **Why:** replicating or reading the `devices` table from a second worker spreads the credential authority; a shared secret between the two workers (internal header, e.g. a static `X-Internal-Key` set as a Worker secret) prevents the authorize route from being a public oracle. **Alternative rejected:** duplicating token verification logic in `apps/ai` — two verifiers drift. **Note:** `devices/context` was considered for reuse but it resolves outlet/register for device onboarding, not role-scoped authorization for a person; a purpose-built route keeps semantics clean. Per-request handshake cost is one internal Worker-to-Worker call (~ms); caching per token (short TTL, invalidated on revoke-list) is a later optimization.

### D3: Classifier-routed tool loop (snap) + GLM synthesis — not an agent with tools
**Choice:** the chat pipeline is a bounded loop, hand-rolled in the route handler (see D8):

1. `Classifier.decide()` (SubQ snap) answers per-tool booleans (`need_sales_summary`, `need_top_products`, `need_low_stock`, `need_shift_cash`, `need_wallets`), a `period` choice (`today`/`yesterday`/`this_week`/`this_month`/`all_time`), and a `sufficient` boolean — all in **one call** (Mastra questions travel together).
2. Deterministic code (a switch, not the model) picks tools from the answers, skipping any already run; drizzle results accumulate into `state` (compact JSON: figures and row counts, not raw dumps). Zero-row results are kept — "no data" is an answer, not a retry trigger.
3. Loop re-classifies sufficiency against question + everything fetched so far; exits on `sufficient` probability > 0.6, no new tools, or `MAX_ROUNDS` (3).
4. GLM (`zai/glm-5.3-flash`) receives question + accumulated results as a pure synthesis prompt — no tool schemas in its context — and streams the Bahasa Indonesia answer.

**Why over an agent with tools:** 2 model calls (snap + GLM) replace 3–4 GLM tool-round-trips where GLM re-reads full tool schemas every round; control flow is auditable code; snap's per-round cost is a fraction of a cent. **Why a loop and not single-shot routing:** dependent chains ("kenapa penjualan turun?" → sales, then top products to explain the drop) emerge from the sufficiency re-check without enumerating every chain. **Guardrails (mandatory):** hard round cap (then synthesize anyway from what exists, or fall through to the fallback agent), oscillation kill (same tool + same params + no new rows → force exit), empty-result-is-data rule. **Confidence-gated fallback:** intent none/low confidence (`< 0.6`) on round 1, or cap exceeded still insufficient → hand the raw message to a full GLM agent-with-tools slow path. **Alternative rejected:** pure agent — emergent but expensive and opaque; single-shot classifier — cheap but blind to intermediate results.

### D4: SubQ Snap decision-model adapter
**Choice:** a custom AI SDK `DecisionModelV4` provider (~80 lines: `specificationVersion: 'v4'`, `supportedQuestionTypes: ['choice','score','boolean']`, `doDecide({state, questions})` POSTing to `https://api.subq.ai/v1/systemone` with `SUBQ_API_KEY`, mapping snap's `noul`→boolean answers). Wrapped in Mastra's `Classifier` (`@mastra/core/classifier`, ≥1.69.0), which calls `doDecide()` and handles refusal answers + validation + retry. Template: `@ai-sdk/typesafe-ai`'s published provider source (verified 1:1 shape; snap's contract matches minus `box`). **Why:** snap is the loop's engine and its pricing ($0.04/1M in, output free) is what makes per-round classification economical. **Zero-adapter fallback:** `jev-latest` via `@ai-sdk/typesafe-ai` if snap's preview proves unstable — swap is one line at the Classifier construction site.

### D5: Money handling
All figures stay integer `minor_units` through every tool result; formatting to Rupiah happens once, in the synthesis instructions (id-ID locale). Tools return raw integers so the model does arithmetic on exact values, not locale-formatted strings.

### D6: Thread storage in a dedicated AI Turso database, with Observational Memory
**Choice:** a separate Turso database (`sakti-pos-ai`) owned by `apps/ai`, holding `@mastra/libsql` storage for threads/messages AND Observational Memory's observation log; the synthesis agent gets `Memory({ storage, options: { observationalMemory: { model: "zai-coding-plan/glm-5.3-flash" } } })` so long-running threads compact into observations instead of growing raw history forever. Client sends **only the new message** per request (OM requirement for client apps). `resourceId` = merchantId, so cross-merchant thread access returns nothing even inside the chat DB. **Why a separate DB:** chat tables have a different growth/retention profile than business data; isolation means separate backups, independent purge jobs (delete threads older than N days), and zero baresync contract coupling — the sync schema is never touched by AI tables, so chat features can ship without regenerating the contract or rebuilding APKs. Tokens are scoped per DB: the AI worker's business-DB credential is READ-ONLY (tools), its write credential only reaches `sakti-pos-ai`. **Why OM specifically:** owners ask follow-ups across days ("bandingkan dengan kemarin", "seperti kemarin itu") — OM persists observations across threads per resource, which raw message history does not. **Alternatives rejected:** business Turso DB (schema coupling + sync-scope risk); local file libsql in the worker (Worker isolates are ephemeral — state must live in Turso); full raw-history retention (unbounded growth, worse follow-up behavior). Client-side localStorage cache of recent answers stays for offline reading — it is presentation caching, not memory.

### D7: Client transport
**Choice:** plain `fetch` SSE over the existing Tauri HTTP plugin (the app already talks to the API over HTTPS; the AI worker gets its own public URL, cors-configured for the app origin). SSE events are typed (`{type:'delta'|'done'|'error'}`). **Alternative rejected:** WebSocket — no need; request/response with streaming is the whole interaction. Client caches the last N answers in `localStorage` under an `ai:` namespace (never a synced table).

### D8: No workflows, no harness — a plain async loop in the route handler
**Choice:** the classify→execute→sufficiency loop is ordinary TypeScript in the Hono route (`for (round…; round < MAX_ROUNDS)` over `classifier.decide()` + awaited drizzle calls), then `Agent.stream()` (plain, non-durable) for synthesis. **Why:** the loop is request-scoped, bounded (≤3 rounds, ~seconds, read-only), and dies clean — the client just retries. Mastra's own durable-agents doc says: short-lived request-scoped calls where the client stays connected → regular `Agent.stream()` is simpler. **Why not workflows:** the user's prior experience — `.dountil()`/`createStep` inputSchema plumbing obscures small specific flows; here control flow must be step-debuggable. **Why not the harness:** durable agents *are* workflows under the hood (stream() serializes into a durable workflow + PubSub + a cache backend that survives Worker isolates — in-memory default does not) and are beta; Goals/Schedules/AgentController solve long-running/objective-driven problems this doesn't have. **Upgrade path kept open:** if dropped mobile streams become a real complaint, wrap the synthesis agent in `createDurableAgent()` and add client `observe(runId)` reconnect — both surfaces are `stream()` with chunked output, so the swap is nearly drop-in.

### D9: Logging and observability
New `[AI:CHAT]` prefix family (`[AI:CHAT:HANDSHAKE]`, `[AI:CHAT:ROUTER]` (per-round snap answers + confidence), `[AI:CHAT:TOOL]`, `[AI:CHAT:MODEL]`, `[AI:CHAT:CLIENT]`), documented in `openspec/APP-LOGGING-DOCS.md` and added to `LOG_FILTER` in `logs/capture-adb-logcat.sh` in the same change (repo rule). Mastra tracing can be enabled later without changing the log contract. No message contents or keys in logs — handshake metadata, router answers, and tool timings only.

## Risks / Trade-offs

- [Two workers, two deploy targets] → the AI service is independently rollback-able; the API change (one route) is minimal and backward-compatible.
- [Handshake latency per message] → acceptable at chat cadence; token-scoped cache later if it shows.
- [Provider outages degrade the assistant] → explicitly specced degraded behavior; the surface is isolated from sales flows; snap is preview-stage — `jev-latest` is the zero-adapter swap (D4).
- [Model cost runaway] → per-merchant daily token cap designed in config but enforcement deferred; monitor via Mastra tracing before enabling.
- [Shared internal secret between workers] → stored as a Worker secret on both sides, rotatable without app releases (device tokens never see it).
- [Prompt injection through order/stock string fields (e.g. product names, shift notes)] → tools return data, GLM only synthesizes; the router is a fixed question set, so injected instructions have no free-form tool selection to exploit; worst case is a confusing answer, never a write or cross-merchant read.
- [Router misclassification (wrong period / skipped tool)] → confidence floor routes to the GLM agent fallback; misrouted-but-answered questions cost one wasted loop, detectable in `[AI:CHAT:ROUTER]` logs.
- [Loop non-termination on adversarial data] → hard cap + oscillation kill guarantee termination in ≤3 rounds.

## Migration Plan

1. Add `POST /api/ai/authorize` to `apps/api` (with tests) — shippable alone, inert until `apps/ai` exists.
2. Scaffold `apps/ai` (Hono + Mastra, snap adapter + router classifier, 5 tools, loop + synthesis, SSE, libsql storage), deploy behind its URL with `ZHIPU_API_KEY`, `SUBQ_API_KEY` + internal secret.
3. POS app: page + route gate + SSE client + offline cache; LOG_FILTER/APP-LOGGING-DOCS updates in the same change.
4. Rollback: delete the page's nav entry (route gate denies owner/supervisor) and/or undeploy `apps/ai`; the API route is inert and harmless. No schema migrations anywhere — rollback is clean by construction.

## Open Questions

- Exact public URL/routing for the AI worker (subdomain vs path on existing domain) — infra detail, decided at deploy time.
- User creates the `sakti-pos-ai` Turso DB before group 5's storage wiring (needs `AI_TURSO_DATABASE_URL` + `AI_TURSO_AUTH_TOKEN` secrets); the business-DB read-only token for tools likewise at group 4.
- Snap preview stability/latency under real traffic — if it disappoints, D4's `jev-latest` swap is the pre-agreed exit.
- Observational Memory's Observer/Reflector model cost: OM runs its own model calls on `zai-coding-plan/glm-5.3-flash` when activation conditions fire; watch usage after launch and consider a cheaper OM model if it dominates the token budget.
