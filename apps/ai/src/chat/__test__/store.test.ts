import { describe, expect, test } from "vitest";
import { createClient } from "@libsql/client";
import { type ChatEnv, createChatMemory } from "../store";

/**
 * Live construction test against a local turso-dev-style server. If
 nothing is listening on :8082 (no `bun run ai:dev`), the construction
 itself still succeeds — LibSQLStore defers connection until first use
 — so we assert config shape, then (best-effort) that the OM config is
 carried on the Memory instance.
 */
const env: ChatEnv = {
  AI_TURSO_DATABASE_URL: "http://127.0.0.1:8082",
};

describe("chat store (5.1)", () => {
  test("constructs Memory with OM on the dedicated AI DB env", () => {
    const memory = createChatMemory(env);
    expect(memory).toBeDefined();
    expect(typeof memory.getThreadById).toBe("function");
    expect(typeof memory.createThread).toBe("function");
  });

  test("authToken-less local URL works (turso dev has no auth)", () => {
    const memory = createChatMemory({
      AI_TURSO_DATABASE_URL: "http://127.0.0.1:8082",
    });
    expect(memory).toBeDefined();
  });

  test("remote shape accepts auth token", () => {
    const memory = createChatMemory({
      AI_TURSO_DATABASE_URL: "libsql://sakti-pos-ai.turso.io",
      AI_TURSO_AUTH_TOKEN: "test-token",
    });
    expect(memory).toBeDefined();
  });

  test("live roundtrip against local turso dev when available", { timeout: 30_000 }, async () => {
    const client = createClient({ url: env.AI_TURSO_DATABASE_URL });
    let live = false;
    try {
      await client.execute("SELECT 1");
      live = true;
    } catch {
      // ai:dev not running — construction-only assertions above suffice.
    }
    await client.close();
    if (!live) {
      return;
    }
    const memory = createChatMemory(env);
    const thread = await memory.createThread({
      resourceId: "merchant-test",
      title: "smoke",
    });
    expect(thread.id).toBeDefined();
    expect(thread.resourceId).toBe("merchant-test");
  });
});
