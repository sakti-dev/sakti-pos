import { createSignal } from "solid-js";
import { render } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Isolated file: the guard pushes real history entries, which would
// pollute the goBackTo tests in adaptive-dialog.test.tsx (jsdom history
// is per test FILE, so a separate file keeps them clean).

let mockMatches: Record<string, boolean> = {};
class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", MockResizeObserver);
const MIN_WIDTH_RE = /\(min-width:\s*([\d.]+)px\)/;
const mockMatchMedia = (query: string): MediaQueryList => {
  const match = query.match(MIN_WIDTH_RE);
  const threshold = match ? Number.parseFloat(match[1]) : Number.POSITIVE_INFINITY;
  const matches = mockMatches[`${threshold}`] ?? false;
  return {
    matches,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  } as unknown as MediaQueryList;
};
const setViewport = (width: number) => {
  mockMatches = {};
  for (const bp of [600, 768, 900, 1200]) {
    mockMatches[`${bp}`] = width >= bp;
  }
};

const flush = () => new Promise((r) => setTimeout(r, 20));

describe("AdaptiveDialog back guard", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", mockMatchMedia);
    window.history.replaceState({ baseline: true }, "", "/catalog");
    vi.spyOn(window.history, "back").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    mockMatches = {};
  });

  const renderOpenDialog = async () => {
    const { AdaptiveDialog, AdaptiveDialogContent } = await import(
      "../adaptive-dialog"
    );
    const [open, setOpen] = createSignal(true);
    render(() => (
      <AdaptiveDialog onOpenChange={setOpen} open={open()}>
        <AdaptiveDialogContent>
          <p>Content</p>
        </AdaptiveDialogContent>
      </AdaptiveDialog>
    ));
    const guardState = window.history.state;
    return { setOpen, guardState };
  };

  it("pops the guard entry when the sheet closes normally", async () => {
    setViewport(375);
    const { setOpen } = await renderOpenDialog();
    setOpen(false);
    await flush();
    expect(window.history.back).toHaveBeenCalledTimes(1);
  }, 15_000);

  it("does NOT pop the guard when navigation already replaced the entry", async () => {
    setViewport(375);
    const { setOpen, guardState } = await renderOpenDialog();
    window.history.pushState({ navigated: true }, "", "/catalog/variant/new");
    expect(window.history.state === guardState).toBe(false);
    setOpen(false);
    await flush();
    expect(window.history.back).not.toHaveBeenCalled();
  }, 15_000);

  it("survives the create-redirect race: push lands after cleanup ran", async () => {
    setViewport(375);
    const { setOpen } = await renderOpenDialog();
    setOpen(false);
    window.history.pushState({ navigated: true }, "", "/catalog/variant/new");
    await flush();
    expect(window.history.back).not.toHaveBeenCalled();
  }, 15_000);
});
