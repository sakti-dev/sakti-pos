import { logAiChat } from "../logger";

const LOG_PREFIX = "TOOL" as const;

/**
 * [AI:CHAT:TOOL] per-execution log (task 4.7): tool name, duration, and
 * the scoped ids from the handshake. Never message content.
 */
export function logToolExecution(input: {
  merchantId: string;
  outletId?: string;
  tool: string;
  durationMs: number;
  rowCount?: number;
}): void {
  logAiChat(LOG_PREFIX, "tool executed", {
    merchant_id: input.merchantId,
    outlet_id: input.outletId ?? null,
    tool: input.tool,
    duration_ms: Number(input.durationMs.toFixed(1)),
    rows: input.rowCount,
  });
}
