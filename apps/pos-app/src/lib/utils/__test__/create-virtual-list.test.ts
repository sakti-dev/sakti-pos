import { createRoot, createSignal } from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createVirtualList } from "../create-virtual-list";

interface Row {
  id: string;
  size: number;
}

const rows = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({ id: `r${i}`, size: 100 }));

/** Scroll container stub with controllable metrics. */
function stubScrollEl(clientHeight: number): HTMLElement {
  const el = document.createElement("div");
  Object.defineProperty(el, "clientHeight", {
    configurable: true,
    value: clientHeight,
  });
  let scrollTop = 0;
  Object.defineProperty(el, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (v: number) => {
      scrollTop = v;
      el.dispatchEvent(new Event("scroll"));
    },
  });
  Object.defineProperty(el, "scrollHeight", {
    configurable: true,
    get: () => 10_000,
  });
  return el;
}

/** Solid effects flush on a macrotask — wait for them. */
const flushEffects = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createVirtualList", () => {
  test("windows items to the visible range plus overscan", async () => {
    await createRoot(async (dispose) => {
      const [items] = createSignal(rows(50));
      const virtual = createVirtualList<Row>({
        estimateSize: (r) => r.size,
        getItemKey: (r) => r.id,
        items,
      });
      const el = stubScrollEl(500);
      virtual.setScrollElement(el);
      await flushEffects();

      // Top of the list: viewport 500px / 100px rows + overscan.
      const keys = virtual.state().items.map((i) => i.key);
      expect(keys[0]).toBe("r0");
      expect(keys.length).toBeLessThan(50);
      expect(keys.length).toBeGreaterThan(0);

      // Scroll deep: the window follows (scrollTop 2000 -> window near r3).
      el.scrollTop = 2000;
      const deep = virtual.state().items.map((i) => i.key);
      expect(deep[0]).toBe("r3");
      expect(deep.at(-1)).not.toBe("r0");

      dispose();
    });
  });

  test("renders everything when the viewport is not laid out (jsdom fallback)", () => {
    createRoot((dispose) => {
      const virtual = createVirtualList<Row>({
        estimateSize: (r) => r.size,
        getItemKey: (r) => r.id,
        items: () => rows(30),
      });
      // No scroll element set at all.
      expect(virtual.state().items).toHaveLength(30);
      expect(virtual.state().totalHeight).toBe(3000);
      dispose();
    });
  });

  test("follow: snaps to bottom on item growth only while the user follows", async () => {
    // Synchronous rAF so the follow snap is deterministic.
    const realRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    }) as typeof window.requestAnimationFrame;

    await createRoot(async (dispose) => {
      const [items, setItems] = createSignal(rows(5));
      const virtual = createVirtualList<Row>({
        estimateSize: (r) => r.size,
        follow: { threshold: 150 },
        getItemKey: (r) => r.id,
        items,
      });
      const el = stubScrollEl(500);
      virtual.setScrollElement(el);
      await flushEffects();

      // userFollowing defaults true -> growth snaps to the bottom.
      setItems(rows(6));
      await flushEffects();
      expect(el.scrollTop).toBe(10_000);

      // User scrolls to the top (distance 9500 >= 150) -> follow stops.
      el.scrollTop = 0;
      setItems(rows(7));
      await flushEffects();
      expect(el.scrollTop).toBe(0);

      dispose();
    });
    window.requestAnimationFrame = realRaf;
  });
});
