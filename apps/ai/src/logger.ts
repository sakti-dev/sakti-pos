/**
 * Structured logging for the AI worker: single-line JSON on console.log —
 * the only output workerd forwards to the dev process (mirrors the API
 * worker's request-log convention). Prefix family: [AI:CHAT:*], documented
 * in openspec/APP-LOGGING-DOCS.md. Never log message contents, tokens,
 * or keys.
 */
export type AiChatLogDomain =
  | "HANDSHAKE"
  | "GUARD"
  | "ROUTER"
  | "TOOL"
  | "MODEL"
  | "CHAT"
  | "CLIENT";

export interface AiChatLogFields {
  confidence?: number;
  duration_ms?: number;
  merchant_id?: string;
  outlet_id?: string | null;
  reason?: string;
  role?: string;
  round?: number;
  status?: number;
  thread_id?: string;
  tool?: string;
  [key: string]: unknown;
}

export function logAiChat(
  domain: AiChatLogDomain,
  msg: string,
  fields: AiChatLogFields = {}
): void {
  console.log(
    JSON.stringify({
      lvl: "info",
      origin: "AI",
      msg: `[AI:CHAT:${domain}] ${msg}`,
      ...fields,
    })
  );
}

export function logAiChatError(
  domain: AiChatLogDomain,
  msg: string,
  fields: AiChatLogFields = {}
): void {
  console.log(
    JSON.stringify({
      lvl: "error",
      origin: "AI",
      msg: `[AI:CHAT:${domain}] ${msg}`,
      ...fields,
    })
  );
}
