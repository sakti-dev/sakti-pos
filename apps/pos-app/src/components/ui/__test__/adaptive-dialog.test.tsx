import { render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ── matchMedia mock ──────────────────────────────────────────────
// jsdom doesn't implement matchMedia. We mock it to return controlled
// matches values so we can simulate different viewport widths.

let mockMatches: Record<string, boolean> = {};

// jsdom doesn't implement ResizeObserver (corvu Drawer needs it)
class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", MockResizeObserver);

const MIN_WIDTH_RE = /\(min-width:\s*([\d.]+)px\)/;

const mockMatchMedia = (query: string): MediaQueryList => {
  const match = query.match(MIN_WIDTH_RE);
  const threshold = match
    ? Number.parseFloat(match[1])
    : Number.POSITIVE_INFINITY;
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

// ── Tests ────────────────────────────────────────────────────────

describe("AdaptiveDialog mode detection", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", mockMatchMedia);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    mockMatches = {};
  });

  // corvu Drawer's open animation makes this wall-clock heavy — it
  // starves past the 5s default when the dev machine is loaded.
  it("renders Drawer (bottom sheet) on mobile (<768px)", async () => {
    setViewport(375);
    const { AdaptiveDialog, AdaptiveDialogTrigger, AdaptiveDialogContent } =
      await import("../adaptive-dialog");
    render(() => (
      <AdaptiveDialog open>
        <AdaptiveDialogTrigger>Open</AdaptiveDialogTrigger>
        <AdaptiveDialogContent>
          <p>Content</p>
        </AdaptiveDialogContent>
      </AdaptiveDialog>
    ));
    const drawerContent = document.querySelector("[data-corvu-drawer-content]");
    expect(drawerContent).not.toBeNull();
  }, 15_000);

  it("renders Dialog (centered) on tablet+ (≥768px)", async () => {
    setViewport(1024);
    const { AdaptiveDialog, AdaptiveDialogTrigger, AdaptiveDialogContent } =
      await import("../adaptive-dialog");
    render(() => (
      <AdaptiveDialog open>
        <AdaptiveDialogTrigger>Open</AdaptiveDialogTrigger>
        <AdaptiveDialogContent>
          <p>Content</p>
        </AdaptiveDialogContent>
      </AdaptiveDialog>
    ));
    const dialogContent = document.querySelector("[data-corvu-dialog-content]");
    const drawerContent = document.querySelector("[data-corvu-drawer-content]");
    expect(dialogContent).not.toBeNull();
    expect(drawerContent).toBeNull();
  });

  it("renders Title and Description in dialog mode", async () => {
    setViewport(1024);
    const {
      AdaptiveDialog,
      AdaptiveDialogContent,
      AdaptiveDialogHeader,
      AdaptiveDialogTitle,
      AdaptiveDialogDescription,
    } = await import("../adaptive-dialog");
    render(() => (
      <AdaptiveDialog open>
        <AdaptiveDialogContent>
          <AdaptiveDialogHeader>
            <AdaptiveDialogTitle>Delete product?</AdaptiveDialogTitle>
            <AdaptiveDialogDescription>
              This cannot be undone.
            </AdaptiveDialogDescription>
          </AdaptiveDialogHeader>
        </AdaptiveDialogContent>
      </AdaptiveDialog>
    ));
    expect(screen.getByText("Delete product?")).toBeTruthy();
    expect(screen.getByText("This cannot be undone.")).toBeTruthy();
  });

  it("renders Title and Description in sheet mode", async () => {
    setViewport(375);
    const {
      AdaptiveDialog,
      AdaptiveDialogContent,
      AdaptiveDialogHeader,
      AdaptiveDialogTitle,
      AdaptiveDialogDescription,
    } = await import("../adaptive-dialog");
    render(() => (
      <AdaptiveDialog open>
        <AdaptiveDialogContent>
          <AdaptiveDialogHeader>
            <AdaptiveDialogTitle>Delete product?</AdaptiveDialogTitle>
            <AdaptiveDialogDescription>
              This cannot be undone.
            </AdaptiveDialogDescription>
          </AdaptiveDialogHeader>
        </AdaptiveDialogContent>
      </AdaptiveDialog>
    ));
    expect(screen.getByText("Delete product?")).toBeTruthy();
    expect(screen.getByText("This cannot be undone.")).toBeTruthy();
  });

  it("renders footer buttons in both modes", async () => {
    setViewport(768);
    const { AdaptiveDialog, AdaptiveDialogContent, AdaptiveDialogFooter } =
      await import("../adaptive-dialog");
    render(() => (
      <AdaptiveDialog open>
        <AdaptiveDialogContent>
          <AdaptiveDialogFooter>
            <button type="button">Cancel</button>
            <button type="button">Delete</button>
          </AdaptiveDialogFooter>
        </AdaptiveDialogContent>
      </AdaptiveDialog>
    ));
    expect(screen.getByText("Cancel")).toBeTruthy();
    expect(screen.getByText("Delete")).toBeTruthy();
  });
});

// ── Back-guard (hardware-back closes the sheet) ──────────────────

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
    // The guard effect pushed its same-path entry during mount.
    const guardState = window.history.state;
    return { open, setOpen, guardState };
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
    // The router landed its push before the cleanup ran.
    window.history.pushState({ navigated: true }, "", "/catalog/variant/new");
    expect(window.history.state === guardState).toBe(false);
    setOpen(false);
    await flush();
    expect(window.history.back).not.toHaveBeenCalled();
  }, 15_000);

  it("survives the create-redirect race: push lands after cleanup ran", async () => {
    setViewport(375);
    const { setOpen } = await renderOpenDialog();
    // Solid flushes the cleanup BEFORE the router's deferred pushState
    // lands — the immediate check would still see the guard entry.
    setOpen(false);
    window.history.pushState({ navigated: true }, "", "/catalog/variant/new");
    await flush();
    expect(window.history.back).not.toHaveBeenCalled();
  }, 15_000);
});
