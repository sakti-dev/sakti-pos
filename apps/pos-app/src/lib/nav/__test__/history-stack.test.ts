import { beforeEach, describe, expect, it } from "vitest";
import {
  goBackTo,
  installHistoryStack,
  stackPathsForTesting,
} from "../history-stack";

/**
 * Real browser history (the vitest DOM provides one). Navigations are
 * simulated the way the Solid router does them: pushState/replaceState
 * calls plus history.back() for hardware back.
 *
 * history.go traversal is asynchronous in the DOM, and the history stack
 * is shared across tests in this file — so every test uses its own path
 * prefix (`/t<n>/…`) and awaits a tick after popping.
 */
const tick = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 20));

/** Poll until the browser pointer actually reached `path` (async traversal). */
async function waitForPath(path: string): Promise<void> {
  for (let i = 0; i < 20; i++) {
    if (window.location.pathname === path) {
      return;
    }
    await tick();
  }
  throw new Error(`history never reached ${path}`);
}

describe("goBackTo", () => {
  beforeEach(() => {
    installHistoryStack();
  });

  function navigate(path: string): void {
    window.history.pushState(null, "", path);
  }

  async function popTo(
    path: string,
    options?: { prefix?: boolean }
  ): Promise<boolean> {
    const popped = goBackTo(path, options);
    // The walk pops entries asynchronously: a single tick raced with
    // in-flight pops under load (flaky full-suite runs). Settle fixed:
    // waitForPath can't be used here — prefix/exact-mismatch and
    // query-carrying pops intentionally do NOT land on `path`.
    for (let i = 0; i < 10; i++) {
      await tick();
    }
    return popped;
  }

  it("pops to the nearest exact match, dropping stale forward entries", async () => {
    navigate("/t1/catalog");
    navigate("/t1/catalog/category/new");
    navigate("/t1/catalog"); // the push-return bug: a duplicated entry
    navigate("/t1/catalog/variant/1");

    const popped = await popTo("/t1/catalog");

    expect(popped).toBe(true);
    expect(window.location.pathname).toBe("/t1/catalog");
    // The duplicated entry and the variant form are now unreachable.
    expect(stackPathsForTesting().slice(0, 2)).toEqual([
      "/t1/catalog",
      "/t1/catalog/category/new",
    ]);
  });

  it("picks the NEAREST match, not the oldest", async () => {
    navigate("/t2/catalog");
    navigate("/t2/other");
    navigate("/t2/catalog");
    navigate("/t2/catalog/category/new");

    await popTo("/t2/catalog");

    // The older /t2/catalog stays below /t2/other; the walk stopped at
    // the newest one.
    expect(stackPathsForTesting().slice(0, 3)).toEqual([
      "/t2/catalog",
      "/t2/other",
      "/t2/catalog",
    ]);
  });

  it("is exact by default — no accidental prefix match", async () => {
    navigate("/t3/catalog");
    navigate("/t3/catalog/products");

    const popped = await popTo("/t3/catalog");

    // "/t3/catalog/products" does NOT satisfy an exact match: the walk
    // pops all the way to the real /t3/catalog entry.
    expect(popped).toBe(true);
    expect(window.location.pathname).toBe("/t3/catalog");
  });

  it("prefix matching is opt-in", async () => {
    navigate("/t4/catalog");
    navigate("/t4/catalog/products");

    // From a page DEEPER than any candidate: the nearest /t4/catalog…
    // entry is the products list, not the catalog root.
    navigate("/t4/catalog/products/new");

    const popped = await popTo("/t4/catalog", { prefix: true });

    expect(popped).toBe(true);
    expect(window.location.pathname).toBe("/t4/catalog/products");
  });

  it("falls back to an in-place replace when the target is not in the stack", async () => {
    // Unique subtree never navigated before — the stack has no /t5/catalog.
    navigate("/t5/catalog/category/new");
    const lengthBefore = window.history.length;

    const popped = await popTo("/t5/catalog");

    expect(popped).toBe(false);
    expect(window.location.pathname).toBe("/t5/catalog");
    // Replace, never push: the closed form cannot come back via back.
    expect(window.history.length).toBe(lengthBefore);
  });

  it("stays correct after hardware back (popstate without pushState)", async () => {
    navigate("/t6/catalog");
    navigate("/t6/catalog/category/new");
    window.history.back(); // hardware back — no wrapper involvement
    await waitForPath("/t6/catalog");

    // Forward again from /t6/catalog, then semantically back.
    navigate("/t6/catalog/variant/1");
    const popped = await popTo("/t6/catalog");

    expect(popped).toBe(true);
    expect(window.location.pathname).toBe("/t6/catalog");
  });

  it("replaceState keeps the entry's position (no phantom growth)", async () => {
    navigate("/t7/catalog");
    navigate("/t7/catalog/detail");
    // Our fallback rewrote the detail entry in place (replace semantics).
    window.history.replaceState(null, "", "/t7/catalog?tab=all");
    const lengthBefore = window.history.length;

    const popped = await popTo("/t7/catalog");

    expect(popped).toBe(true);
    expect(window.location.pathname).toBe("/t7/catalog");
    // Neither the replace nor the pop grew the stack.
    expect(window.history.length).toBe(lengthBefore);
  });

  it("attaches the target's query to the landed entry after the pop", async () => {
    // Catalog root entered with NO tab (produk default), then a variant
    // form saved — back must land on /catalog AS the varian tab.
    navigate("/t8/catalog");
    navigate("/t8/catalog/variant/1");

    const popped = await popTo("/t8/catalog?tab=varian");

    expect(popped).toBe(true);
    expect(window.location.pathname).toBe("/t8/catalog");
    expect(window.location.search).toBe("?tab=varian");
  });

  it("falls back to a replace carrying the query when not in the stack", async () => {
    navigate("/t9/catalog/category/new");
    const lengthBefore = window.history.length;

    const popped = await popTo("/t9/catalog?tab=kategori");

    expect(popped).toBe(false);
    expect(window.location.pathname).toBe("/t9/catalog");
    expect(window.location.search).toBe("?tab=kategori");
    // Replace, never push.
    expect(window.history.length).toBe(lengthBefore);
  });
});
