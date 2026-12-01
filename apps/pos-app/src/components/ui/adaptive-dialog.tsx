import CorvuDialog from "@corvu/dialog";
import Drawer from "@corvu/drawer";
import type { ComponentProps, JSX } from "solid-js";
import {
  createEffect,
  createMemo,
  onCleanup,
  Show,
  splitProps,
} from "solid-js";

import { XCloseIcon } from "~/assets";
import { useBreakpoints } from "~/lib/ui/breakpoints";
import { armClickGuardIfPointerClose } from "~/lib/ui/dialog-click-guard";
import { useDismissibleVisibility } from "~/lib/ui/dismissible-stack";
import { createKeyboardInset } from "~/lib/ui/keyboard-inset";
import { cn, createLogger } from "~/lib/utils";

const logger = createLogger({ domain: "POS", module: "dialog" });

/**
 * Android hardware back closes the sheet instead of navigating the page.
 * While open, one same-path guard entry is pushed onto the history stack;
 * a popstate while the guard is current closes the sheet (the back press
 * consumed its own entry). Closing the sheet any other way (select,
 * outside tap, ✕) pops the guard back off — unless navigation already
 * moved off it (e.g. the variant create-redirect), in which case the
 * guard entry stays behind harmlessly as a same-path entry that
 * `goBackTo` resolves to like any other.
 */
function useDialogBackGuard(props: {
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
}) {
  createEffect(() => {
    if (props.open !== true) {
      return;
    }
    let closedByBack = false;
    window.history.pushState(
      { ...(window.history.state as object), __dialogGuard: true },
      "",
      window.location.href
    );
    const guardState = window.history.state;
    const onPop = () => {
      closedByBack = true;
      props.onOpenChange?.(false);
    };
    window.addEventListener("popstate", onPop);
    onCleanup(() => {
      window.removeEventListener("popstate", onPop);
      // Defer the guard-pop past the current microtask queue: when a
      // navigation was requested right before the sheet closed (picker
      // create-redirect), the router's pushState lands AFTER this cleanup
      // runs — checking immediately would still see the guard entry and
      // history.back() straight into the bounce.
      setTimeout(() => {
        const stillOnGuard = window.history.state === guardState;
        logger.debug("back_guard_cleanup", {
          closed_by_back: closedByBack,
          still_on_guard: stillOnGuard,
          path: window.location.pathname,
        });
        if (!closedByBack && stillOnGuard) {
          window.history.back();
        }
      }, 0);
    });
  });
}

// ── Root ─────────────────────────────────────────────────────────
// Swaps between corvu Dialog (tablet+) and Drawer (mobile).
// Drawer internally renders Dialog.Root, so Dialog.* sub-components
// work inside both.

interface AdaptiveDialogProps {
  breakPoints?: (number | null)[];
  children: JSX.Element;
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
  snapPoints?: number[];
  /** Focus trap on/off. Defaults to false: the trap's containment
      refocuses the first input on blur — on Android that pops the
      keyboard back open while the sheet is closing. */
  trapFocus?: boolean;
}

function AdaptiveDialog(props: AdaptiveDialogProps) {
  const breakpoints = useBreakpoints();
  useDialogBackGuard(props);

  // Outside-tap closes fire on `pointerup` (overlay unmounts) — the same
  // interaction's `click` then lands on the element beneath (e.g. a
  // product card re-opening a new dialog). Swallow exactly that click.
  const handleOpenChange = (open: boolean): void => {
    if (!open) {
      armClickGuardIfPointerClose();
    }
    props.onOpenChange?.(open);
  };

  return (
    <Show
      fallback={
        <Drawer
          breakPoints={props.breakPoints}
          onOpenChange={handleOpenChange}
          open={props.open}
          side="bottom"
          /* 60% sheet by default: shorter than the viewport, so the
             sheet rides above the keyboard when an input inside is
             focused (full-height sheets sit behind it). */
          snapPoints={props.snapPoints ?? [0, 0.6, 1]}
          trapFocus={props.trapFocus ?? false}
        >
          {props.children}
        </Drawer>
      }
      when={breakpoints.md}
    >
      <CorvuDialog
        onOpenChange={handleOpenChange}
        open={props.open}
        trapFocus={props.trapFocus ?? false}
      >
        {props.children}
      </CorvuDialog>
    </Show>
  );
}

// ── Trigger ──────────────────────────────────────────────────────
// SHARED: Dialog.Trigger works inside both Dialog and Drawer
// (Drawer provides Dialog context internally).

function AdaptiveDialogTrigger(
  props: ComponentProps<typeof CorvuDialog.Trigger>
) {
  return <CorvuDialog.Trigger {...props} />;
}

// ── Content ──────────────────────────────────────────────────────
// SWAPS: Dialog.Content (centered) vs Drawer.Content (bottom sheet)

interface AdaptiveDialogContentProps {
  children?: JSX.Element;
  class?: string;
}

function AdaptiveDialogContent(props: AdaptiveDialogContentProps) {
  const breakpoints = useBreakpoints();
  const isTablet = () => breakpoints.md;
  const dialogCtx = CorvuDialog.useContext();
  const dialogId = () => dialogCtx.dialogId();
  const { isTopmost, show, hide } = useDismissibleVisibility(dialogId());
  const keyboard = createKeyboardInset();

  // Track open/close to push/pop from the stack
  createMemo(() => {
    if (dialogCtx.open()) {
      show();
    } else {
      hide();
    }
  });

  const overlayDimmed = () =>
    isTopmost() ? "" : "bg-transparent backdrop-blur-none";

  const contentDimmed = () =>
    isTopmost()
      ? ""
      : "opacity-0 pointer-events-none transition-opacity duration-200";

  return (
    <Show
      fallback={
        // ── Sheet mode (Drawer) ──
        <Drawer.Portal>
          <Drawer.Overlay
            class={cn(
              "fixed inset-0 z-70 bg-background/80 backdrop-blur-sm data-transitioning:transition-opacity data-transitioning:duration-standard data-transitioning:ease-[cubic-bezier(0.32,0.72,0,1)]",
              overlayDimmed()
            )}
          />
          <Drawer.Content
            class={cn(
              "fixed inset-x-0 bottom-0 z-70 flex max-h-[85vh] w-full flex-col gap-4 overflow-hidden rounded-t-lg border-2 border-border bg-card px-3 pt-1.5 pb-3 shadow-card data-transitioning:transition-transform data-transitioning:duration-standard data-transitioning:ease-[cubic-bezier(0.32,0.72,0,1)] sm:px-6 sm:pb-6",
              contentDimmed()
            )}
            style={{
              bottom: `${keyboard.inset()}px`,
              "max-height": keyboard.inset()
                ? `${Math.min(0.85 * keyboard.layoutHeight(), keyboard.visibleHeight())}px`
                : undefined,
            }}
          >
            <div class="mx-auto h-1 w-9 shrink-0 cursor-grab rounded-full bg-border active:cursor-grabbing" />
            {props.children}
          </Drawer.Content>
        </Drawer.Portal>
      }
      when={isTablet()}
    >
      {/* ── Dialog mode (centered) ── */}
      <CorvuDialog.Portal>
        <CorvuDialog.Overlay
          class={cn(
            "fixed inset-0 z-70 bg-background/80 backdrop-blur-sm transition-opacity duration-standard ease-standard data-[closed]:opacity-0 data-[open]:opacity-100",
            overlayDimmed()
          )}
        />
        <CorvuDialog.Content
          class={cn(
            "fixed top-1/2 left-1/2 z-70 grid max-h-dvh w-full max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-lg border-2 border-border bg-background p-6 shadow-card transition-all duration-standard ease-standard data-[closed]:scale-95 data-[open]:scale-100 data-[closed]:opacity-0 data-[open]:opacity-100",
            props.class,
            contentDimmed()
          )}
        >
          {props.children}
          <CorvuDialog.Close
            aria-label="Close"
            class="absolute top-4 right-4 rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          >
            <XCloseIcon class="size-4" />
            <span class="sr-only">Close</span>
          </CorvuDialog.Close>
        </CorvuDialog.Content>
      </CorvuDialog.Portal>
    </Show>
  );
}

// ── Header (plain div, same in both modes) ───────────────────────

function AdaptiveDialogHeader(props: ComponentProps<"div">) {
  const [, rest] = splitProps(props, ["class"]);
  return (
    <div
      class={cn(
        "-mt-1.5 flex flex-col gap-1.5 text-center md:text-left",
        props.class
      )}
      {...rest}
    />
  );
}

// ── Footer (plain div, same in both modes) ───────────────────────

function AdaptiveDialogFooter(props: ComponentProps<"div">) {
  const [, rest] = splitProps(props, ["class"]);
  return (
    <div
      class={cn(
        "flex flex-col-reverse gap-2 md:flex-row md:justify-end",
        props.class
      )}
      {...rest}
    />
  );
}

// ── Title ────────────────────────────────────────────────────────
// SHARED: Dialog.Label works inside both Dialog and Drawer.

function AdaptiveDialogTitle(
  props: ComponentProps<(typeof CorvuDialog)["Label"]>
) {
  const [, rest] = splitProps(props, ["class"]);
  return (
    <CorvuDialog.Label
      class={cn(
        "font-display font-semibold text-foreground text-subheading",
        props.class
      )}
      {...rest}
    />
  );
}

// ── Description ──────────────────────────────────────────────────
// SHARED: Dialog.Description works inside both Dialog and Drawer.

function AdaptiveDialogDescription(
  props: ComponentProps<(typeof CorvuDialog)["Description"]>
) {
  const [, rest] = splitProps(props, ["class"]);
  return (
    <CorvuDialog.Description
      class={cn("text-body-sm text-muted-foreground", props.class)}
      {...rest}
    />
  );
}

export {
  AdaptiveDialog,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogFooter,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogTrigger,
};
