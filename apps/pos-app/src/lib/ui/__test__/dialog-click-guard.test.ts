import { beforeEach, describe, expect, test, vi } from "vitest";

import {
  armClickGuardIfPointerClose,
  resetClickGuardForTests,
  swallowNextClick,
} from "../dialog-click-guard";

function makeCountingButton(): { button: HTMLButtonElement; count: () => number } {
  const button = document.createElement("button");
  let count = 0;
  button.addEventListener("click", () => {
    count += 1;
  });
  document.body.appendChild(button);
  return { button, count: () => count };
}

describe("dialog click guard", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    resetClickGuardForTests();
  });

  test("swallowNextClick eats the next click, then disarms", async () => {
    const { button, count } = makeCountingButton();

    swallowNextClick();
    button.click();
    expect(count()).toBe(0);

    // Auto-disarm after 400ms — the next click lands normally.
    await new Promise((resolve) => setTimeout(resolve, 450));
    button.click();
    expect(count()).toBe(1);
  });

  test("mounts a full-screen shield while armed (absorbs :active/hit-test)", async () => {
    const shield = (): Element | null =>
      document.querySelector("[data-dialog-click-shield]");

    swallowNextClick();
    expect(shield()).not.toBeNull();

    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(shield()).toBeNull();
  });

  test("armClickGuardIfPointerClose arms after a pointerup", async () => {
    const { button, count } = makeCountingButton();

    document.dispatchEvent(new Event("pointerup"));
    armClickGuardIfPointerClose();

    button.click();
    expect(count()).toBe(0);

    await new Promise((resolve) => setTimeout(resolve, 450));
    button.click();
    expect(count()).toBe(1);
  });

  test("no pointer recently → guard stays unarmed (✕ / back closes)", async () => {
    const { button, count } = makeCountingButton();

    armClickGuardIfPointerClose();
    button.click();
    expect(count()).toBe(1);

    vi.useFakeTimers();
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();
    expect(count()).toBe(1);
  });
});
