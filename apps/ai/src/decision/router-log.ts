import type { AuthContext } from "../auth";
import { logAiChat } from "../logger";
import type { RouterQuestionId } from "./router";

/**
 * Minimal shape of the classifier's answer record for one round — only
 * what the loop needs. Booleans carry a probability; the period choice
 * carries the selected key.
 */
export type RouterAnswers = Record<
  RouterQuestionId,
  | { type: "boolean"; probability: number }
  | { type: "choice"; choice: string }
  | { type: "refusal" }
>;

export interface RouterLogInput {
  answers: RouterAnswers;
  auth: Pick<AuthContext, "merchantId" | "outletId" | "role">;
  round: number;
}

/**
 * Per-round router log ([AI:CHAT:ROUTER]): the answers + confidence only.
 * Never the message content. Booleans log their probability; the period
 * choice logs the selected key; refusals log as such.
 */
export function logRouterRound({ auth, round, answers }: RouterLogInput): void {
  const fields: Record<string, unknown> = {
    merchant_id: auth.merchantId,
    outlet_id: auth.outletId,
    role: auth.role,
    round,
  };
  for (const [id, answer] of Object.entries(answers)) {
    if (answer.type === "boolean") {
      fields[id] = Number(answer.probability.toFixed(3));
    } else if (answer.type === "choice") {
      fields[id] = answer.choice;
    } else {
      fields[id] = "refusal";
    }
  }
  logAiChat("ROUTER", "round answers", fields);
}

/** Read the boolean probability from an answer (refusals/missing → 0). */
export function boolProbability(
  answer: RouterAnswers[RouterQuestionId] | undefined
): number {
  return answer?.type === "boolean" ? answer.probability : 0;
}

/** Read the choice key from an answer (refusals → undefined). */
export function choiceKey(
  answer: RouterAnswers[RouterQuestionId]
): string | undefined {
  return answer.type === "choice" ? answer.choice : undefined;
}
