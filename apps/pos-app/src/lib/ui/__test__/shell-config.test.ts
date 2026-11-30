import { describe, expect, it } from "vitest";
import { getNavKey, getZone } from "../shell-config";

describe("getZone", () => {
  it("laporan is a full-screen flow route (no dashboard chrome)", () => {
    // Regression: /laporan fell through to the "shell" zone, so the default
    // dashboard layout (TopBar + sidebar rail + notch nav) wrapped the page
    // on top of its own header.
    expect(getZone("/laporan", false)).toBe("flow");
    expect(getZone("/laporan", true)).toBe("flow");
  });

  it("home stays a shell route", () => {
    expect(getZone("/", false)).toBe("shell");
  });

  it("assistant is a full-screen flow route (no dashboard chrome)", () => {
    // The assistant renders on SubPageShell like riwayat/cash-register; a
    // missing FLOW_ROUTES entry would wrap it in the dashboard layout.
    expect(getZone("/assistant", false)).toBe("flow");
    expect(getZone("/assistant", true)).toBe("flow");
  });

  it("auth routes stay full-screen", () => {
    expect(getZone("/auth/pin", false)).toBe("auth");
  });
});

describe("getNavKey", () => {
  it("laporan highlights home nav", () => {
    // Laporan is reached from the home menu; no dedicated nav entry yet.
    expect(getNavKey("/laporan")).toBe("home");
  });
});

it("cooking-recipe subtree is full-screen flow routes", () => {
  expect(getZone("/cooking-recipe", false)).toBe("flow");
  expect(getZone("/cooking-recipe", true)).toBe("flow");
  expect(getZone("/cooking-recipe/new", false)).toBe("flow");
  expect(getZone("/cooking-recipe/cr-1", false)).toBe("flow");
});

it("dining editor + board are full-screen flow routes", () => {
  // missing FLOW_ROUTES entries would wrap them in the dashboard layout.
  expect(getZone("/tables", false)).toBe("flow");
  expect(getZone("/tables", true)).toBe("flow");
  expect(getZone("/transactions/meja", false)).toBe("flow");
  expect(getZone("/transactions/meja", true)).toBe("flow");
});
