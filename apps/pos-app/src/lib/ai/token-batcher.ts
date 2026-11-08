export interface TokenBatcher {
  append: (key: string, delta: string) => void;
  dispose: () => void;
}

export interface TokenBatcherOptions {
  /** When false, each append flushes immediately (no microtask batching). */
  batch?: boolean;
}

/**
 * Batches high-frequency text deltas by key ("text" / "thinking").
 * Flushes accumulated text on the next microtask, collapsing N append
 * calls into one store mutation per key — streaming a long answer must
 * not run a produce() per token.
 */
export function createTokenBatcher(
  onFlush: (key: string, accumulatedText: string) => void,
  options?: TokenBatcherOptions
): TokenBatcher {
  const batch = options?.batch ?? true;

  if (!batch) {
    return {
      append(key, delta) {
        onFlush(key, delta);
      },
      dispose() {
        /* no-op — no buffer to clear in unbatched mode */
      },
    };
  }

  const buffer = new Map<string, string>();
  let scheduled = false;

  function flush(): void {
    scheduled = false;
    for (const [key, text] of buffer) {
      onFlush(key, text);
    }
    buffer.clear();
  }

  return {
    append(key, delta) {
      buffer.set(key, (buffer.get(key) ?? "") + delta);
      if (!scheduled) {
        scheduled = true;
        queueMicrotask(flush);
      }
    },
    dispose() {
      if (scheduled) {
        flush();
      }
      buffer.clear();
    },
  };
}
