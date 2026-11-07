# Proposal

## Why

Owners and supervisors currently answer routine business questions ("berapa penjualan hari ini?", "stok apa yang mau habis?", "kenapa selisih kas shift tadi?") by navigating reports screen by screen or querying nothing at all. The merchant data to answer these questions already exists, is authoritative on the server (Turso), and syncs to every device — but there is no conversational surface that can reason across tables. An AI assistant turns that data into answers in natural language (Bahasa Indonesia), which is the fastest path to insight for non-technical POS users.

The model and framework landscape is ready now: Mastra runs on Cloudflare Workers (where the API already deploys), `zai/glm-5.3-flash` is a first-class Mastra model at $0.15/$0.50 per 1M tokens, and SubQ Snap (a ~$0.04/1M typed-decision model, public preview) is a viable cheap classification tier.

## What Changes

- Add a new `apps/ai` service: a standalone Hono + Mastra worker, separate from `apps/api`, exposing a streaming chat endpoint (SSE) for the POS app.
- Add a token-trust handshake: `apps/ai` never stores credentials; it verifies the device/session token by calling `apps/api` (new internal authorize route) and receives `{merchantId, outletId?, role, staffId}`. The agent's tools are scoped to those resolved IDs.
- Add a role gate: owner and supervisor only in the first slice; kasir gets 403.
- Add read-only analytics tools to the agent, each a parameterized drizzle query against the server DB with hard `merchant_id` (and `outlet_id` for supervisor) filters and `deleted_at IS NULL`: sales summary, top products, low stock, shift cash history, wallet balances.
- Add an "Asisten AI" page in `apps/pos-app` (owner/supervisor navigation), with SSE streaming client, offline/"butuh internet" state, and local caching of the last N answers in localStorage (never in synced tables).
- Add AI-specific logging with a new `[AI:CHAT]` prefix family, wired into `openspec/APP-LOGGING-DOCS.md` and `logs/capture-adb-logcat.sh` LOG_FILTER.
- NOT in this change: write actions (stock adjustments, product edits) via the assistant — deferred with a designed path (Mastra human-in-the-loop + existing API endpoints). NOT in this change: SubQ Snap classifier tier (intent routing, period extraction, guardrails) — deferred to a follow-up; `jev-latest`/TypeSafe AI is the zero-adapter alternative when that work starts.

## Capabilities

### New Capabilities

- `ai-assistant`: The conversational AI surface for owner/supervisor analytics — auth handshake with `apps/api`, role gating, read-only scoped tools, streaming chat, offline behavior, and client UI requirements.

### Modified Capabilities

<!-- None: existing capabilities' requirements are unchanged. The assistant is strictly additive, reads via the server DB directly, and does not alter auth, sync, orders, or any existing flow. -->

## Impact

- **New code:** `apps/ai/` (Hono + `@mastra/core` + `@mastra/libsql`, new worker deployment alongside `apps/api`).
- **`apps/api`:** one small new internal route (`POST /api/ai/authorize` or reuse of `devices/context`) that resolves a device/session token to tenancy + role. No existing route behavior changes.
- **`apps/pos-app`:** new page + route registration, nav entry gated to owner/supervisor (`canAccessRoute` allowlists — mind the gate-destination rule), SSE client, new Tauri/network considerations none (plain HTTPS fetch).
- **Dependencies:** `@mastra/core`, `@mastra/libsql`, `hono` (new, in `apps/ai` only); `ZHIPU_API_KEY` secret in the AI worker.
- **Cost surface:** per-message token spend; per-merchant daily caps designed but enforced in a later phase.
- **Data:** chat threads live in `apps/ai`'s own libsql storage — never in the baresync scope, never in the server Turso business DB.
