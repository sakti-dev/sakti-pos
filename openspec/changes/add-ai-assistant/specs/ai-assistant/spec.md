# Spec Delta: ai-assistant

## Purpose

Defines the conversational AI assistant capability for Sakti POS: how the assistant service authenticates requests, enforces tenancy and role scoping, exposes read-only business analytics through natural-language chat, streams answers to the POS app, and behaves when the device is offline. The assistant is strictly additive — it must never become a dependency of any sales-critical flow.

## ADDED Requirements

### Requirement: Token-trust authorization handshake

The AI service MUST NOT store or verify POS credentials itself. Every chat request MUST present the device's existing device/session token; the AI service MUST resolve it by calling the API service's authorize endpoint, and MUST receive in response the caller's `merchantId`, `role`, `staffId`, and (when resolved) `outletId`. If the API service rejects or fails to answer the handshake, the AI service MUST reject the chat request with an authentication error. The AI service MUST NOT accept merchant or outlet identifiers from the request body as authoritative — tenancy comes only from the handshake result.

#### Scenario: Valid device token
- **WHEN** a chat request carries a valid device token and the API authorize endpoint resolves it to merchant M, outlet O, role supervisor
- **THEN** the AI service processes the request scoped to merchant M and outlet O with supervisor permissions

#### Scenario: Invalid or revoked device token
- **WHEN** a chat request carries a token the API authorize endpoint rejects
- **THEN** the AI service returns an authentication error and generates no model calls

#### Scenario: Forged tenancy attempt
- **WHEN** a request body contains a `merchantId` or `outletId` different from the handshake result
- **THEN** the AI service ignores the body values and scopes all work to the handshake result

### Requirement: Role gate

Chat access MUST be limited to owner and supervisor roles. A kasir (or any other role) MUST receive a forbidden response before any model call is made. Future roles are denied by default.

#### Scenario: Kasir attempts chat
- **WHEN** the handshake resolves a kasir role
- **THEN** the AI service returns a forbidden response without invoking the language model

#### Scenario: Owner attempts chat
- **WHEN** the handshake resolves an owner role
- **THEN** the chat request proceeds

### Requirement: Read-only tools with hard scoping

All agent tools MUST be read-only queries over business data. Every query MUST filter by the handshake-resolved `merchant_id`, MUST respect soft deletes (`deleted_at IS NULL`), and MUST additionally filter by `outlet_id` when the caller is a supervisor locked to an outlet. Free-form SQL execution MUST NOT be exposed to the model. No tool may mutate business data.

#### Scenario: Merchant isolation
- **WHEN** an owner of merchant A asks about sales
- **THEN** every tool result contains only merchant A rows, even if merchants B and C exist in the same database

#### Scenario: Supervisor outlet lock
- **WHEN** a supervisor locked to outlet O asks about stock
- **THEN** tool results contain only outlet O rows

#### Scenario: Soft-deleted rows excluded
- **WHEN** a product has `deleted_at` set
- **THEN** it does not appear in any tool result

### Requirement: Streaming chat endpoint

The AI service MUST expose a chat endpoint that streams the assistant's answer to the client as server-sent events, including incremental text deltas and a terminal event (completion or error). Each conversation thread MUST preserve prior context within the thread so follow-up questions work.

#### Scenario: Multi-turn follow-up
- **WHEN** the user asks "penjualan hari ini?" and then "bandingkan dengan kemarin" in the same thread
- **THEN** the second answer reflects the prior exchange without the user restating context

#### Scenario: Upstream model failure mid-stream
- **WHEN** the model provider connection fails after partial output
- **THEN** the client receives a terminal error event and the UI shows a retryable failure, not a silently truncated answer

### Requirement: Offline and degraded behavior

The assistant is an online-only surface. When the device has no connectivity, the assistant page MUST show a clear offline state ("butuh internet") and MUST NOT block or degrade any other POS functionality. The client MUST keep the last N answers available locally (in local storage, outside the sync scope) so the page is not a dead end.

#### Scenario: Airplane mode
- **WHEN** the device is offline and the user opens the Asisten AI page
- **THEN** the page shows the offline state, previous cached answers remain readable, and sending a new message is disabled or fails with the offline message

#### Scenario: Assistant service unreachable while online
- **WHEN** the network is up but the AI service cannot be reached
- **THEN** the chat shows a retryable error and the rest of the app is unaffected

### Requirement: Answer integrity

Assistant answers that state business figures MUST be derived from tool results, not invented. The agent's instructions MUST require citing which data source produced any numeric claim. When a tool call fails, the assistant MUST say it could not retrieve the data rather than guessing.

#### Scenario: No data for period
- **WHEN** the merchant has zero orders in the requested period
- **THEN** the assistant states there were no sales rather than producing a fabricated figure

#### Scenario: Tool failure
- **WHEN** the sales-summary tool errors
- **THEN** the assistant reports that sales data is unavailable right now

### Requirement: Non-interference with sales-critical flows

The assistant MUST be an isolated surface: no POS flow may wait on it, and its failure or absence MUST NOT affect orders, shifts, sync, or printing. The client MUST NOT preload or poll the assistant automatically on app start.

#### Scenario: AI service down at app open
- **WHEN** the AI service is unavailable and the user opens the app and makes a sale
- **THEN** the sale flow completes normally with no AI-related delay or error surfaced

### Requirement: Diagnostic logging

The AI service and the POS client MUST emit structured logs with the `[AI:CHAT]` prefix family (documented in APP-LOGGING-DOCS) covering: handshake outcome (role, merchant, outlet — no tokens), tool invocations with durations, model errors, and client-side send/receive failures. Logs MUST NOT contain chat message contents or API keys.

#### Scenario: Investigating a failed chat
- **WHEN** a chat request fails and support reads the logs
- **THEN** the handshake result, failing step, and error reason are identifiable from `[AI:CHAT]` entries without any token or message content in the log
