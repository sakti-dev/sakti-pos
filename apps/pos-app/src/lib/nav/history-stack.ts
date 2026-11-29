/**
 * Semantic back for subpages: `goBackTo("/catalog")` walks the real browser
 * history backwards to the nearest matching entry and pops to it, so the
 * stale forward entries (forms already saved) become unreachable — the app
 * back button AND the Android hardware back both stay clean.
 *
 * Why not `navigate(-1)`: it depends on where the user came FROM, so any
 * unusual entry path (picker, dialog, deep link) lands somewhere wrong.
 * Why not `navigate(path)`: pushing on return pollutes the stack — every
 * back press then re-opens an already-submitted form.
 *
 * Mechanism: every pushState/replaceState is tagged with a monotonic
 * `__stackIdx` inside history.state. The browser IS the stack — there is no
 * separate pointer to desync; the current position is always read from
 * `history.state`, so hardware back / swipe back (which fire popstate
 * without touching our wrapper) reconcile for free. A pathname lookup
 * (idx → pathname Map) resolves the nearest match; entries not found after
 * a reload fall back to an in-place replace, which can never loop back into
 * the closed page.
 */

import { createLogger } from "~/lib/utils";

const logger = createLogger({ domain: "POS", module: "nav" });

const STACK_IDX_KEY = "__stackIdx";

const pathByIdx = new Map<number, string>();
let installed = false;

/** Split "…" into its pathname and query ("", or "?…"). */
function splitTarget(target: string): [string, string] {
  const q = target.indexOf("?");
  return q === -1 ? [target, ""] : [target.slice(0, q), target.slice(q)];
}

let nativePushState: History["pushState"] | null = null;
let nativeReplaceState: History["replaceState"] | null = null;

function pathnameOf(url: string | URL | null | undefined): string {
  if (!url) {
    return window.location.pathname;
  }
  const parsed = new URL(url, window.location.href);
  return parsed.pathname;
}

function currentIdx(): number {
  const state = window.history.state as Record<string, unknown> | null;
  return typeof state?.[STACK_IDX_KEY] === "number"
    ? (state[STACK_IDX_KEY] as number)
    : 0;
}

/**
 * Installs the history instrumentation. Idempotent — call once at app
 * bootstrap, before the router renders.
 */
export function installHistoryStack(): void {
  if (installed) {
    return;
  }
  installed = true;

  nativePushState = window.history.pushState.bind(window.history);
  nativeReplaceState = window.history.replaceState.bind(window.history);

  window.history.pushState = (data, unused, url) => {
    // The browser truncates its forward stack and appends right after the
    // CURRENT entry (also true after a hardware back) — derive the new
    // index from the current position, never from a global counter.
    const idx = currentIdx() + 1;
    pathByIdx.set(idx, pathnameOf(url));
    logger.info("nav_push", { idx, path: pathnameOf(url) });
    nativePushState?.(
      { ...(data as object), [STACK_IDX_KEY]: idx },
      unused,
      url
    );
  };

  window.history.replaceState = (data, unused, url) => {
    // A replace rewrites the CURRENT entry — keep its idx (or tag the
    // initial entry if the app replaced before anything was pushed).
    const idx = currentIdx();
    pathByIdx.set(idx, pathnameOf(url));
    logger.info("nav_replace", { idx, path: pathnameOf(url) });
    nativeReplaceState?.(
      { ...(data as object), [STACK_IDX_KEY]: idx },
      unused,
      url
    );
  };

  // Tag the initial entry so goBackTo always has a defined current position.
  const initialIdx = currentIdx();
  pathByIdx.set(initialIdx, window.location.pathname);
  if (
    (window.history.state as Record<string, unknown> | null)?.[STACK_IDX_KEY] ==
    null
  ) {
    nativeReplaceState?.(
      { ...(window.history.state as object), [STACK_IDX_KEY]: initialIdx },
      "",
      window.location.href
    );
  }
}

function matches(entry: string, target: string, prefix: boolean): boolean {
  return prefix ? entry.startsWith(target) : entry === target;
}

/** In-place replace: same history length, the closed page stays gone. */
function replaceInPlace(path: string): void {
  const idx = currentIdx();
  pathByIdx.set(idx, path);
  nativeReplaceState?.(
    { ...(window.history.state as object), [STACK_IDX_KEY]: idx },
    "",
    path
  );
  // The router listens on popstate, not replaceState — announce the change.
  window.dispatchEvent(
    new PopStateEvent("popstate", { state: window.history.state })
  );
}

export interface GoBackToOptions {
  /** Match any pathname under `path` instead of the exact pathname only. */
  readonly prefix?: boolean;
}

/**
 * Walk browser history backwards to the nearest entry matching `path`
 * (exact pathname by default, `{ prefix: true }` to match a subtree).
 * Returns true when a history entry was found and popped to; false when
 * the target was not in the reachable stack and the current entry was
 * replaced instead (cold start / post-reload — never pushes, so the back
 * button cannot loop into the page being left).
 */
export function goBackTo(path: string, options: GoBackToOptions = {}): boolean {
  const { prefix = false } = options;
  const [matchPath, matchQuery] = splitTarget(path);
  const from = currentIdx();
  for (let idx = from - 1; idx >= 0; idx--) {
    const entry = pathByIdx.get(idx);
    if (entry !== undefined && matches(entry, matchPath, prefix)) {
      if (matchQuery !== "") {
        // Attach the desired query once the traversal lands on the target
        // entry — mutating earlier would rewrite the WRONG entry, because
        // history.go() completes asynchronously.
        const attachQuery = () => {
          window.removeEventListener("popstate", attachQuery);
          const idx = currentIdx();
          pathByIdx.set(idx, matchPath);
          nativeReplaceState?.(
            { ...(window.history.state as object), [STACK_IDX_KEY]: idx },
            "",
            matchPath + matchQuery
          );
        };
        window.addEventListener("popstate", attachQuery);
      }
      window.history.go(idx - from);
      return true;
    }
  }
  replaceInPlace(matchPath + matchQuery);
  return false;
}

/** Test + diagnostics helper: resolved pathnames from newest to oldest. */
export function stackPathsForTesting(): string[] {
  const from = currentIdx();
  const out: string[] = [];
  for (let idx = from; idx >= 0; idx--) {
    const entry = pathByIdx.get(idx);
    if (entry !== undefined) {
      out.push(entry);
    }
  }
  return out;
}
