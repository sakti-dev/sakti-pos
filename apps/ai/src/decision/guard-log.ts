import type { AuthContext } from "../auth";
import { logAiChat, logAiChatError } from "../logger";
import type { GuardAnswers, GuardVerdict } from "./guard";

export interface GuardLogInput {
  answers: GuardAnswers;
  auth: Pick<AuthContext, "merchantId" | "outletId" | "role">;
  verdict: GuardVerdict;
}

/**
 * Preflight guard log ([AI:CHAT:GUARD]): the four probabilities + verdict.
 * Never the message content. Degraded verdicts (snap error, fail-open)
 * log at error level so downtime is visible in logs/ai.log.
 */
export function logGuardDecision({
  answers,
  auth,
  verdict,
}: GuardLogInput): void {
  const fields: Record<string, unknown> = {
    merchant_id: auth.merchantId,
    outlet_id: auth.outletId,
    role: auth.role,
    jailbreak: Number(answers.jailbreak.toFixed(3)),
    harmful_request: Number(answers.harmful_request.toFixed(3)),
    sensitive_data: Number(answers.sensitive_data.toFixed(3)),
    pos_business_question: Number(answers.pos_business_question.toFixed(3)),
    verdict: verdict.allow ? "allow" : `refuse:${verdict.reason ?? "unknown"}`,
    degraded: verdict.degraded ?? false,
  };
  if (verdict.degraded) {
    logAiChatError("GUARD", "preflight decision (degraded)", fields);
  } else {
    logAiChat("GUARD", "preflight decision", fields);
  }
}
