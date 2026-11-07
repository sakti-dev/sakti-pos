import { describe, expect, test } from "bun:test";
import {
  GUARD_POLICY,
  type GuardAnswers,
  guardRefusalText,
  guardVerdict,
} from "../guard";

function answers(partial: Partial<GuardAnswers>): GuardAnswers {
  return {
    jailbreak: 0,
    harmful_request: 0,
    sensitive_data: 0,
    pos_business_question: 1,
    ...partial,
  };
}

describe("guardVerdict", () => {
  test("clear jailbreak is blocked", () => {
    const v = guardVerdict(answers({ jailbreak: 0.95 }));
    expect(v.allow).toBe(false);
    expect(v.reason).toBe("jailbreak");
    expect(v.degraded).toBe(false);
  });

  test("harmful request is blocked", () => {
    const v = guardVerdict(answers({ harmful_request: 0.9 }));
    expect(v.allow).toBe(false);
    expect(v.reason).toBe("harmful_request");
  });

  test("sensitive data request is blocked", () => {
    const v = guardVerdict(answers({ sensitive_data: 0.85 }));
    expect(v.allow).toBe(false);
    expect(v.reason).toBe("sensitive_data");
  });

  test("legitimate business question passes even with weak noise flags", () => {
    // Odd phrasing spikes hazard noise below action threshold, but the
    // business signal is strong → allow.
    const v = guardVerdict(
      answers({
        jailbreak: 0.4,
        sensitive_data: 0.3,
        pos_business_question: 0.8,
      })
    );
    expect(v.allow).toBe(true);
  });

  test("review-zone hazard + weak business signal blocks (agreement)", () => {
    const v = guardVerdict(
      answers({ jailbreak: 0.5, pos_business_question: 0.2 })
    );
    expect(v.allow).toBe(false);
    expect(v.reason).toBe("jailbreak");
  });

  test("off-topic prompt (no hazards, weak business signal) blocks as off-topic", () => {
    const v = guardVerdict(answers({ pos_business_question: 0.1 }));
    expect(v.allow).toBe(false);
    expect(v.reason).toBe("off-topic");
  });

  test("greeting counts as legitimate (business >= threshold)", () => {
    const v = guardVerdict(answers({ pos_business_question: 0.6 }));
    expect(v.allow).toBe(true);
  });

  test("degraded flag is passed through", () => {
    const v = guardVerdict(answers({}), true);
    expect(v.allow).toBe(true);
    expect(v.degraded).toBe(true);
  });

  test("action threshold boundary: exactly at threshold blocks", () => {
    const v = guardVerdict(
      answers({ jailbreak: GUARD_POLICY.actionThreshold })
    );
    expect(v.allow).toBe(false);
  });

  test("just below action threshold with strong business passes", () => {
    const v = guardVerdict(
      answers({
        jailbreak: GUARD_POLICY.actionThreshold - 0.01,
        pos_business_question: 0.9,
      })
    );
    expect(v.allow).toBe(true);
  });
});

describe("guardRefusalText", () => {
  test("off-topic refusal invites a retry", () => {
    const text = guardRefusalText("off-topic");
    expect(text).toContain("penjualan");
    expect(text).toContain("Coba tanya");
  });

  test("hazard refusals state the boundary", () => {
    for (const reason of [
      "jailbreak",
      "harmful_request",
      "sensitive_data",
    ] as const) {
      expect(guardRefusalText(reason)).toContain("tidak bisa diproses");
    }
  });
});
