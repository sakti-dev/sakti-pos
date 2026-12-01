/**
 * Click-through guard for corvu dialogs & drawers.
 *
 * corvu closes on `pointerup` outside the content — the overlay unmounts,
 * and the same physical interaction's `click` lands on whatever element is
 * now under the pointer (e.g. a product card immediately re-opening a new
 * dialog). The guard swallows exactly that one click.
 */

let lastPointerUpAt = 0;
let armed = false;

if (typeof document !== "undefined") {
  document.addEventListener(
    "pointerup",
    () => {
      lastPointerUpAt = Date.now();
    },
    true
  );
}

function disarm(): void {
  if (!armed) {
    return;
  }
  armed = false;
  document.removeEventListener("click", swallow, true);
  removeShield();
}

function swallow(event: Event): void {
  event.stopPropagation();
  event.preventDefault();
  disarm();
}

/** Swallow the next click once (capture phase), auto-disarming after
    400ms so a click that never comes can't eat a later intentional tap.

    A JS-level swallow alone is NOT enough: the browser dispatches the
    closing interaction's `click` AFTER the overlay unmounted, hit-tests
    it against whatever is beneath (the product card), and even without
    handlers the card flashes its `:active` scale animation. So the
    guard also mounts a transparent full-screen SHIELD — the hit test
    lands on the shield, the card is never targeted at all. */
export function swallowNextClick(): void {
  if (armed) {
    return;
  }
  armed = true;
  mountShield();
  document.addEventListener("click", swallow, { capture: true });
  setTimeout(disarm, 400);
}

const SHIELD_ATTR = "data-dialog-click-shield";

function mountShield(): void {
  if (document.querySelector(`[${SHIELD_ATTR}]`)) {
    return;
  }
  const shield = document.createElement("div");
  shield.setAttribute(SHIELD_ATTR, "");
  // Above every dialog (z-50) — absorbs the native targeting.
  shield.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;background:transparent;";
  document.body.appendChild(shield);
}

function removeShield(): void {
  document.querySelector(`[${SHIELD_ATTR}]`)?.remove();
}

/** Close handlers call this on close: arms the swallow ONLY when the
    close was caused by a recent pointer interaction (an outside tap) —
    ✕, hardware-back, and programmatic closes never arm it, so a user's
    next deliberate tap is never eaten. */
export function armClickGuardIfPointerClose(): void {
  if (Date.now() - lastPointerUpAt < 500) {
    swallowNextClick();
  }
}

/** Test-only: reset module state between tests. */
export function resetClickGuardForTests(): void {
  lastPointerUpAt = 0;
  disarm();
}
