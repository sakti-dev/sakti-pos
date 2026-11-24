import { createMemoryHistory, MemoryRouter, Route } from "@solidjs/router";
import { render, screen, waitFor } from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Timer Batch page contract: free-unit target validated live by formisch +
 * valibot (typo = inline error, Mulai disabled), store-driven running UI with
 * add-batch / lift / always-available "Sesi selesai", and session restore on
 * mount. Starting a session does NOT touch the DB — Batch 1 exists only after
 * the cook taps Tambah batch (the oil is still heating).
 */
const FORMAT_ERROR_PATTERN = /Format salah\. Contoh: 9, 50s, 1h30m/;
const DISH_NAME_PATTERN = /Goreng Ayam/;
const BATCH_ID_PATTERN = /timer-batch-/;
const COUNTDOWN_9M_PATTERN = /09:00/;

const mocks = vi.hoisted(() => ({
  db: {
    startSession: vi.fn(),
    addBatch: vi.fn(),
    activeSession: vi.fn(),
    liftBatch: vi.fn(),
    endSession: vi.fn(),
    sweepStale: vi.fn(async () => 0),
    remainingMs: (
      batch: { enteredAt: number; targetMillis: number },
      now: number
    ) => batch.enteredAt + batch.targetMillis - now,
  },
  invoke: vi.fn(async () => ({ batchIds: [] })),
  addPluginListener: vi.fn(async () => ({
    unregister: async () => {},
  })),
}));

vi.mock("~/db/cook-timer", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/db/cook-timer")>();
  return {
    ...actual,
    startSession: mocks.db.startSession,
    addBatch: mocks.db.addBatch,
    activeSession: mocks.db.activeSession,
    liftBatch: mocks.db.liftBatch,
    endSession: mocks.db.endSession,
    sweepStale: mocks.db.sweepStale,
  };
});

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
  addPluginListener: mocks.addPluginListener,
}));

import CookTimerPage from "../index";

const batch = (over: Record<string, unknown> = {}) => ({
  id: "b-1",
  dishName: "Goreng Ayam",
  targetMillis: 540_000,
  label: "Batch 1",
  enteredAt: Date.now(),
  status: "active",
  liftedAt: null,
  ...over,
});

const renderPage = () =>
  render(() => (
    <MemoryRouter history={createMemoryHistory()}>
      <Route component={CookTimerPage} path="/" />
    </MemoryRouter>
  ));

const typeTarget = async (value: string) => {
  const input = screen.getByTestId("timer-target");
  await userEvent.clear(input);
  await userEvent.type(input, value);
};

beforeEach(() => {
  mocks.db.activeSession.mockResolvedValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Timer Batch — setup", () => {
  it("shows the inline format error for a typo like 1g and keeps Mulai disabled", async () => {
    renderPage();
    await typeTarget("1g");
    expect(await screen.findByTestId("timer-target-error")).toHaveTextContent(
      FORMAT_ERROR_PATTERN
    );
    expect(screen.getByTestId("timer-start")).toHaveProperty("disabled", true);
  });

  it("Mulai is enabled for a valid value", async () => {
    renderPage();
    await typeTarget("9");
    expect(screen.getByTestId("timer-start")).toHaveProperty("disabled", false);
  });

  it("starting a session does NOT create a batch — the oil is still heating", async () => {
    renderPage();
    await typeTarget("9");
    await userEvent.click(screen.getByTestId("timer-start"));
    expect(await screen.findByTestId("timer-add-batch")).toBeTruthy();
    expect(mocks.db.startSession).not.toHaveBeenCalled();
    expect(screen.queryByTestId(BATCH_ID_PATTERN)).toBeNull();
    expect(screen.getByTestId("timer-empty-hint")).toBeTruthy();
  });

  it("Batch 1 is created by the FIRST Tambah batch", async () => {
    mocks.db.startSession.mockResolvedValue(batch());
    renderPage();
    await typeTarget("9");
    await userEvent.click(screen.getByTestId("timer-start"));
    await userEvent.click(await screen.findByTestId("timer-add-batch"));
    await waitFor(() => {
      expect(mocks.db.startSession).toHaveBeenCalledWith({
        dishName: "Masakan",
        targetMillis: 540_000,
      });
    });
    expect(await screen.findByTestId("timer-countdown-b-1")).toHaveTextContent(
      COUNTDOWN_9M_PATTERN
    );
  });
});

describe("Timer Batch — running", () => {
  it("restores a running session on mount (restart-safe)", async () => {
    mocks.db.activeSession.mockResolvedValue({
      dishName: "Goreng Ayam",
      targetMillis: 540_000,
      batches: [batch()],
      activeCount: 1,
      liftedCount: 0,
    });
    renderPage();
    expect(await screen.findByTestId("timer-add-batch")).toBeTruthy();
    expect(screen.getByTestId("timer-session-card")).toHaveTextContent(
      DISH_NAME_PATTERN
    );
  });

  it("shows the fired card with a lift button when a batch hits target", async () => {
    const fired = batch({
      id: "b-done",
      enteredAt: Date.now() - 600_000, // target 9m passed 1m ago
    });
    mocks.db.activeSession.mockResolvedValue({
      dishName: "Goreng Ayam",
      targetMillis: 540_000,
      batches: [fired],
      activeCount: 1,
      liftedCount: 0,
    });
    renderPage();
    const lift = await screen.findByTestId("timer-lift-b-done");
    expect(lift).toBeTruthy();
    await userEvent.click(lift);
    await waitFor(() => {
      expect(mocks.db.liftBatch).toHaveBeenCalledWith(
        "b-done",
        expect.any(Number)
      );
    });
  });

  it("adds a second batch via the Tambah batch button", async () => {
    mocks.db.activeSession.mockResolvedValue({
      dishName: "Goreng Ayam",
      targetMillis: 540_000,
      batches: [batch()],
      activeCount: 1,
      liftedCount: 0,
    });
    mocks.db.addBatch.mockResolvedValue(batch({ id: "b-2", label: "Batch 2" }));
    renderPage();
    await userEvent.click(await screen.findByTestId("timer-add-batch"));
    await waitFor(() => {
      expect(mocks.db.addBatch).toHaveBeenCalled();
    });
  });

  it("Sesi selesai is always available and wipes the session on double-tap confirm", async () => {
    mocks.db.activeSession.mockResolvedValue({
      dishName: "Goreng Ayam",
      targetMillis: 540_000,
      batches: [batch()],
      activeCount: 1,
      liftedCount: 0,
    });
    renderPage();
    await userEvent.click(await screen.findByTestId("timer-end-session"));
    await userEvent.click(screen.getByTestId("timer-end-session"));
    await waitFor(() => {
      expect(mocks.db.endSession).toHaveBeenCalled();
    });
    // Back to the setup form.
    expect(await screen.findByTestId("timer-setup")).toBeTruthy();
  });
});
