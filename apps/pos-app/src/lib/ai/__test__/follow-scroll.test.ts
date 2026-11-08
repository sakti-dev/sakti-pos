import { createRoot, createSignal } from "solid-js";
import { describe, expect, test, vi } from "vitest";
import { createFollowScroll } from "../create-follow-scroll";

/** A jsdom element has no layout — stub the scroll metrics. */
function stubScrollEl(metrics: {
  scrollHeight: number;
  clientHeight: number;
}): {
  el: HTMLElement;
  scrollToMock: ReturnType<typeof vi.fn>;
} {
  const el = document.createElement("div");
  let scrollTop = 0;
  const scrollToMock = vi.fn(({ top }: { top: number }) => {
    scrollTop = top;
  });
  el.scrollTo = scrollToMock as unknown as typeof el.scrollTo;
  Object.defineProperty(el, "scrollHeight", {
    configurable: true,
    get: () => metrics.scrollHeight,
  });
  Object.defineProperty(el, "clientHeight", {
    configurable: true,
    get: () => metrics.clientHeight,
  });
  Object.defineProperty(el, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (v: number) => {
      scrollTop = v;
    },
  });
  return { el, scrollToMock };
}

/** Solid effects flush on a macrotask — wait for them. */
const flushEffects = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

describe("createFollowScroll", () => {
  test("pins to bottom while following, stops when the user scrolls up", async () => {
    await createRoot(async (dispose) => {
      const { el, scrollToMock } = stubScrollEl({
        scrollHeight: 900,
        clientHeight: 400,
      });
      const [trigger, setTrigger] = createSignal(0);
      const { onScroll } = createFollowScroll({
        element: () => el,
        trigger,
        threshold: 24,
      });

      // User at the bottom: 500 (scrollTop) + 400 = 900 -> following.
      el.scrollTop = 500;
      onScroll();
      setTrigger(1);
      await flushEffects();
      expect(scrollToMock).toHaveBeenCalledWith({ top: 900 });

      // User scrolls far up: 100 + 400 = 500 < 900 - 24 -> not following.
      el.scrollTop = 100;
      onScroll();
      scrollToMock.mockClear();
      setTrigger(2);
      await flushEffects();
      expect(scrollToMock).not.toHaveBeenCalled();

      dispose();
    });
  });

  test("resumes following when the user returns near the bottom", async () => {
    await createRoot(async (dispose) => {
      const { el, scrollToMock } = stubScrollEl({
        scrollHeight: 900,
        clientHeight: 400,
      });
      const [trigger, setTrigger] = createSignal(0);
      const { onScroll } = createFollowScroll({
        element: () => el,
        trigger,
        threshold: 24,
      });

      el.scrollTop = 100; // far from bottom
      onScroll();
      setTrigger(1);
      await flushEffects();
      expect(scrollToMock).not.toHaveBeenCalled();

      el.scrollTop = 480; // 480 + 400 = 880 >= 900 - 24 -> following again
      onScroll();
      setTrigger(2);
      await flushEffects();
      expect(scrollToMock).toHaveBeenCalledWith({ top: 900 });

      dispose();
    });
  });
});
