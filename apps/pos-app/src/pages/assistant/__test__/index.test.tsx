import { createMemoryHistory, MemoryRouter, Route } from "@solidjs/router";
import { render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiChatTransport } from "~/lib/ai/client";

/**
 * Asisten AI page contract. Only the transport + identity are mocked —
 * the chat store, session, and SSE parser run for REAL, so these tests
 * exercise the actual streaming pipeline: cached-thread hydration, live
 * streaming render (thinking + tool row + answer), accordion behavior
 * DURING streaming, error state, and the offline state.
 */
const mocks = vi.hoisted(() => ({
  fetchAiIdentity: vi.fn(),
  transport: null as AiChatTransport | null,
}));

vi.mock("~/lib/ai/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/lib/ai/client")>();
  return {
    ...actual,
    fetchAiIdentity: mocks.fetchAiIdentity,
    // The page creates its session with the default transport; inject ours.
    createAiChatSession: () =>
      actual.createAiChatSession(
        mocks.transport ?? {
          getJson: () => Promise.resolve({}),
          postSse: () => Promise.reject(new Error("no transport in test")),
        }
      ),
  };
});

import AssistantPage from "../index";

const OFFLINE_PATTERN = /butuh internet/i;
const SEBAGIAN_PATTERN = /sebagian/;
const SEND_NAME_PATTERN = /kirim/i;
const MENGAMBIL_PATTERN = /Mengambil data toko/;

const event = (e: unknown): string => `data: ${JSON.stringify(e)}\n\n`;

/** Transport streaming the given SSE chunks, gated before the LAST chunk. */
function controlledTransport(chunks: string[]): {
  transport: AiChatTransport;
  release: () => void;
} {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      for (const chunk of chunks.slice(0, -1)) {
        controller.enqueue(encoder.encode(chunk));
      }
      await gate;
      controller.enqueue(encoder.encode(chunks.at(-1) ?? ""));
      controller.close();
    },
  });
  return {
    transport: {
      getJson: () => Promise.resolve({}),
      postSse: () =>
        Promise.resolve(
          new Response(stream, {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
          })
        ),
    },
    release: () => release(),
  };
}

/** Transport streaming ALL chunks immediately (no gate). */
function sseTransport(chunks: string[]): AiChatTransport {
  const body = chunks.join("");
  return {
    getJson: () => Promise.resolve({}),
    postSse: () =>
      Promise.resolve(
        new Response(body, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      ),
  };
}

const renderPage = () =>
  render(() => {
    const history = createMemoryHistory();
    history.set({ value: "/assistant" });
    return (
      <MemoryRouter history={history}>
        <Route component={AssistantPage} path="/assistant" />
      </MemoryRouter>
    );
  });

const typeAndSubmit = (text: string) => {
  const input = screen.getByPlaceholderText(
    "Tanya apa saja soal tokomu…"
  ) as HTMLInputElement;
  input.focus();
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input
    .closest("form")
    ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
};

beforeEach(() => {
  localStorage.clear();
  mocks.transport = null;
  mocks.fetchAiIdentity.mockReset();
  mocks.fetchAiIdentity.mockResolvedValue({
    principalId: "u-owner-1",
    role: "owner",
    merchantId: "m-1",
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Asisten AI page", () => {
  it("renders the page shell with title and input", () => {
    renderPage();
    expect(screen.getByText("Asisten AI")).toBeTruthy();
    expect(
      screen.getByPlaceholderText("Tanya apa saja soal tokomu…")
    ).toBeTruthy();
  });

  it("hydrates cached answers from localStorage on mount", async () => {
    localStorage.setItem(
      "ai:thread/ai-thread-u-owner-1",
      JSON.stringify([
        {
          question: "omzet?",
          parts: [{ type: "text", text: "cached answer", isStreaming: false }],
          status: "done",
        },
      ])
    );
    renderPage();
    expect(await screen.findByText("omzet?")).toBeTruthy();
    expect(await screen.findByText("cached answer")).toBeTruthy();
  });

  it("streams a full turn: thinking, tool row, and the answer", async () => {
    mocks.transport = controlledTransport([
      event({ type: "thinking-delta", text: "mikir" }),
      event({ type: "tool", tool: "request_data", status: "running" }),
      event({ type: "tool", tool: "request_data", status: "done", rows: 5 }),
      event({ type: "delta", text: "Rp2.350" }),
      event({ type: "done" }),
    ]).transport;
    renderPage();
    await waitFor(() => expect(mocks.fetchAiIdentity).toHaveBeenCalled());
    typeAndSubmit("omzet hari ini?");
    await waitFor(() => screen.getByText("omzet hari ini?"));
    await waitFor(() => screen.getByText("Rp2.350"));
    // Collapsed tool row summary + rows count
    expect(screen.getByText(MENGAMBIL_PATTERN)).toBeTruthy();
    expect(screen.getByText("5 baris")).toBeTruthy();
    // The thinking step collapsed itself once the turn is done.
    expect(screen.getByText("Berpikir")).toBeTruthy();
  });

  it("keeps the thinking accordion user-collapsed while MORE deltas stream", async () => {
    const { transport, release } = controlledTransport([
      event({ type: "thinking-delta", text: "mikir part 1" }),
      event({ type: "thinking-delta", text: " part 2" }),
      event({ type: "done" }),
    ]);
    mocks.transport = transport;
    renderPage();
    await waitFor(() => expect(mocks.fetchAiIdentity).toHaveBeenCalled());
    typeAndSubmit("q");
    // While streaming, the thinking step auto-expands…
    await waitFor(() => screen.getByText("Sedang berpikir…"));
    // …the user collapses it manually…
    document
      .querySelector("[data-slot='collapsible-trigger']")
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    // …more deltas arrive while still gated open…
    release();
    // …and the step STAYS collapsed (userToggled survives streaming).
    await waitFor(() => screen.getByText("Berpikir"));
    expect(screen.queryByText("Sedang berpikir…")).toBeNull();
  });

  it("shows an error banner with the message and a retry action", async () => {
    mocks.transport = sseTransport([
      event({ type: "error", message: "model unreachable" }),
    ]);
    renderPage();
    await waitFor(() => expect(mocks.fetchAiIdentity).toHaveBeenCalled());
    typeAndSubmit("omzet?");
    await waitFor(() => screen.getByText("model unreachable"));
    expect(screen.getByTestId("assistant-retry")).toBeTruthy();
  });

  it("disables send and shows the offline banner when offline", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    renderPage();
    await waitFor(() => expect(screen.getByText(OFFLINE_PATTERN)).toBeTruthy());
    const send = screen.getByRole("button", { name: SEND_NAME_PATTERN });
    expect((send as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps the send button disabled while a turn is streaming", async () => {
    const { transport, release } = controlledTransport([
      event({ type: "delta", text: "sebagian" }),
      event({ type: "done" }),
    ]);
    mocks.transport = transport;
    renderPage();
    await waitFor(() => expect(mocks.fetchAiIdentity).toHaveBeenCalled());
    typeAndSubmit("q");
    await waitFor(() => {
      const send = screen.getByRole("button", {
        name: SEND_NAME_PATTERN,
      }) as HTMLButtonElement;
      expect(send.disabled).toBe(true);
    });
    await waitFor(() => screen.getByText(SEBAGIAN_PATTERN));
    release();
    // Turn finished (done event) — but the draft was cleared on submit,
    // so re-type before expecting the button to re-enable.
    await waitFor(() => screen.getByText(SEBAGIAN_PATTERN));
    const input = screen.getByPlaceholderText(
      "Tanya apa saja soal tokomu…"
    ) as HTMLInputElement;
    await waitFor(() => expect(input.disabled).toBe(false));
    input.value = "q lagi";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 50));
      const send = screen.getByRole("button", {
        name: SEND_NAME_PATTERN,
      }) as HTMLButtonElement;
      // eslint-disable-next-line no-console
      const inp = screen.getByPlaceholderText(
        "Tanya apa saja soal tokomu…"
      ) as HTMLInputElement;
      console.log(
        `POLL ${i}: disabled=${send.disabled} inputDisabled=${inp.disabled} inputValue="${inp.value}"`
      );
    }
    await waitFor(() => {
      const send = screen.getByRole("button", {
        name: SEND_NAME_PATTERN,
      }) as HTMLButtonElement;
      expect(send.disabled).toBe(false);
    });
  });
});
