import { createLogger } from "~/lib/utils/logger";
import type { AiTurn } from "./chat-store";

/** A persisted turn: the store turn without its runtime-only id. */
export type CachedTurn = Omit<AiTurn, "id">;

const log = createLogger({ domain: "AI", module: "cache" });

/**
 * Offline answer cache — plain localStorage, deliberately NOT a synced table
 * (chat never enters the baresync contract). Holds the last N completed
 * turns per thread so the assistant page still shows recent answers with
 * no connectivity; sending always requires the network.
 */

const KEY_PREFIX = "ai:thread/";
export const MAX_CACHED_TURNS = 20;

function keyFor(threadId: string): string {
  // Thread ids are generated locally (safe charset), but guard anyway.
  return KEY_PREFIX + encodeURIComponent(threadId);
}

function isValidTurn(value: unknown): value is CachedTurn {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const turn = value as Partial<CachedTurn>;
  if (typeof turn.question !== "string" || !Array.isArray(turn.parts)) {
    return false;
  }
  return turn.parts.every((part) => {
    if (typeof part !== "object" || part === null) {
      return false;
    }
    // Guards against caches written by older builds (shape drift): a part
    // without a CURRENT-schema type can never match a render branch, so it
    // would silently hide the assistant's answer. Drop, never migrate.
    return (
      part.type === "thinking" ||
      part.type === "tool" ||
      (part.type === "text" && typeof part.text === "string")
    );
  });
}

export function loadCachedThread(threadId: string): CachedTurn[] {
  try {
    const raw = localStorage.getItem(keyFor(threadId));
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error("not an array");
    }
    const turns = parsed.filter(isValidTurn);
    if (turns.length === 0) {
      // Nothing usable (stale shape or garbage) — worse than no cache.
      localStorage.removeItem(keyFor(threadId));
      return [];
    }
    return turns;
  } catch {
    // Corrupted cache is worse than no cache — drop it silently.
    localStorage.removeItem(keyFor(threadId));
    return [];
  }
}

export function appendCachedTurn(threadId: string, turn: CachedTurn): void {
  if (turn.status !== "done") {
    // Never persist half-streamed or failed turns as answers.
    return;
  }
  const turns = loadCachedThread(threadId);
  turns.push(turn);
  const capped =
    turns.length > MAX_CACHED_TURNS
      ? turns.slice(turns.length - MAX_CACHED_TURNS)
      : turns;
  try {
    localStorage.setItem(keyFor(threadId), JSON.stringify(capped));
  } catch (error) {
    // Quota full — the cache is best-effort; answer flow continues.
    log.warn("cache_write_failed", { error: String(error) });
  }
}

export function clearCachedThread(threadId: string): void {
  localStorage.removeItem(keyFor(threadId));
}
