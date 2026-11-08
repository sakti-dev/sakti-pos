import { beforeEach, describe, expect, test, vi } from "vitest";
import { type AiChatTransport, fetchAiIdentity, threadIdFor } from "../client";

/**
 * Thread identity contract: ONE thread per principal, DERIVED from the
 * server identity (never stored client-side). Owner and manager threads
 * never mix; the id survives reinstalls because it is re-derived after
 * auth instead of read from localStorage.
 */

describe("threadIdFor", () => {
  test("derives a stable id from the principal", () => {
    expect(threadIdFor("u-owner-1")).toBe("ai-thread-u-owner-1");
    expect(threadIdFor("u-owner-1")).toBe(threadIdFor("u-owner-1"));
  });

  test("different principals never share a thread", () => {
    expect(threadIdFor("u-owner")).not.toBe(threadIdFor("s-manager-1"));
  });
});

describe("fetchAiIdentity", () => {
  const okTransport = (body: unknown): AiChatTransport => ({
    getJson: () => Promise.resolve(body),
    postSse: () => Promise.reject(new Error("not used")),
  });

  test("returns the identity fields", async () => {
    const identity = await fetchAiIdentity(
      okTransport({ principalId: "u-1", role: "owner", merchantId: "m-1" })
    );
    expect(identity).toEqual({
      principalId: "u-1",
      role: "owner",
      merchantId: "m-1",
    });
  });

  test("throws on a malformed identity response", async () => {
    await expect(
      fetchAiIdentity(okTransport({ principalId: 42 }))
    ).rejects.toThrow("Identity response malformed");
  });
});

beforeEach(() => {
  vi.restoreAllMocks();
});
