import { type Accessor, createEffect } from "solid-js";

/**
 * Follow-to-bottom scrolling, ported from sakti-code's create-virtual-list
 * follow behavior. Tracks user intent: the element auto-pins to the bottom
 * ONLY while the user is near the bottom (within `threshold` px). If the
 * user scrolls up, streaming growth no longer yanks them down — scrolling
 * back near the bottom re-enables following.
 */

export interface FollowScrollOptions {
  /** Reactive accessor for the scrollable element. */
  element: () => HTMLElement | undefined;
  /** Distance from the bottom (px) that still counts as "following". */
  threshold?: number;
  /** Reactive trigger that fires on new content (e.g. streamed text). */
  trigger: Accessor<unknown>;
}

export function createFollowScroll(options: FollowScrollOptions): {
  /** Attach to the element's onScroll to track user intent. */
  onScroll: () => void;
} {
  const threshold = options.threshold ?? 150;
  let following = true;
  let selfScrolling = false;

  createEffect(() => {
    options.trigger();
    const el = options.element();
    // jsdom and some embedded webviews lack Element.scrollTo — skip pinning.
    if (!el || typeof el.scrollTo !== "function" || !following) {
      return;
    }
    selfScrolling = true;
    el.scrollTo({ top: el.scrollHeight });
    queueMicrotask(() => {
      selfScrolling = false;
    });
  });

  const onScroll = (): void => {
    if (selfScrolling) {
      return;
    }
    const el = options.element();
    if (!el) {
      return;
    }
    following = el.scrollTop + el.clientHeight >= el.scrollHeight - threshold;
  };

  return { onScroll };
}
