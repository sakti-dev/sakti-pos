import { TbOutlineSend } from "solid-icons/tb";
import {
  createSignal,
  For,
  Match,
  onCleanup,
  onMount,
  Show,
  Switch,
} from "solid-js";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import { Markdown } from "~/components/ui/markdown";
import type { AiTurn } from "~/lib/ai/chat-store";
import {
  createAiChatSession,
  fetchAiIdentity,
  hydrateSession,
  threadIdFor,
} from "~/lib/ai/client";
import { estimateTurnHeight } from "~/lib/ai/estimate-turn-height";
import {
  createVirtualList,
  type VirtualListControls,
  type VirtualListItem,
} from "~/lib/utils/create-virtual-list";
import { createLogger } from "~/lib/utils/logger";
import { ThinkingStep } from "./components/thinking-step";
import { ToolRow } from "./components/tool-row";

const log = createLogger({ domain: "AI", module: "assistant" });

const INPUT_PLACEHOLDER = "Tanya apa saja soal tokomu…";

/**
 * One assistant turn rendered coding-agent style: parts appear in wire
 * order (thinking -> tools -> answer), exactly like sakti-code's
 * timeline. `turn` is a store proxy mutated IN PLACE by the session —
 * this component is created once per turn and never remounted, which is
 * what keeps accordions open and the Markdown animation smooth while
 * tokens stream in.
 */
const TurnView = (props: {
  onRetry?: (turn: AiTurn) => void;
  turn: AiTurn;
}) => {
  const isStreaming = () => props.turn.status === "streaming";

  return (
    <div class="flex flex-col gap-2" data-component="assistant-turn">
      {/* User question bubble */}
      <div class="flex justify-end">
        <div class="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-primary-foreground text-sm">
          {props.turn.question}
        </div>
      </div>

      {/* Parts in wire order: thinking / tool steps, then the answer. */}
      <div class="flex flex-col" data-slot="assistant-steps">
        <For each={props.turn.parts}>
          {(part, i) => (
            <Switch>
              <Match keyed when={part.type === "thinking" ? part : undefined}>
                {(p) => (
                  <ThinkingStep
                    isLast={i() === props.turn.parts.length - 1}
                    part={p}
                  />
                )}
              </Match>
              <Match keyed when={part.type === "tool" ? part : undefined}>
                {(p) => (
                  <ToolRow
                    isLast={i() === props.turn.parts.length - 1}
                    part={p}
                  />
                )}
              </Match>
              <Match keyed when={part.type === "text" ? part : undefined}>
                {(p) => (
                  <div
                    class="rounded-2xl rounded-bl-sm border border-border bg-card px-3 py-2"
                    data-slot="assistant-answer"
                  >
                    <Markdown isStreaming={p.isStreaming} text={p.text} />
                  </div>
                )}
              </Match>
            </Switch>
          )}
        </For>
      </div>

      {/* Waiting placeholder until the first part arrives */}
      <Show when={isStreaming() && props.turn.parts.length === 0}>
        <div
          class="animate-pulse text-muted-foreground text-sm"
          data-slot="assistant-waiting"
        >
          Menyusun jawaban…
        </div>
      </Show>

      {/* Error state with retry */}
      <Show when={props.turn.status === "error"}>
        <div
          class="flex items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive text-sm"
          data-slot="assistant-error"
        >
          <span>{props.turn.error ?? "Gagal menjawab."}</span>
          <button
            class="shrink-0 rounded-lg border border-destructive/40 px-2 py-1 font-medium text-xs"
            data-testid="assistant-retry"
            onClick={() => props.onRetry?.(props.turn)}
            type="button"
          >
            Coba lagi
          </button>
        </div>
      </Show>
    </div>
  );
};

export default function AssistantPage() {
  const [threadId, setThreadId] = createSignal<string | undefined>(undefined);
  const [identityError, setIdentityError] = createSignal(false);
  const [draft, setDraft] = createSignal("");
  const [online, setOnline] = createSignal(navigator.onLine);
  const session = createAiChatSession();
  // biome-ignore lint/suspicious/noUnassignedVariables: Assigned by SolidJS compiler transform
  let inputRef: HTMLInputElement | undefined;

  /** Any in-flight wire owns the input — includes an in-place retry. */
  const busy = () =>
    session.store.turns.some((turn) => turn.status === "streaming");

  const initIdentity = async () => {
    setIdentityError(false);
    try {
      const { principalId } = await fetchAiIdentity();
      const id = threadIdFor(principalId);
      // ONE thread per principal, derived from server identity — never
      // stored, never random. OM memory + the cache both key on it.
      setThreadId(id);
      hydrateSession(session, id);
      log.info("assistant_opened", { threadId: id });
    } catch (error) {
      setThreadId(undefined);
      setIdentityError(true);
      log.error("assistant_identity_failed", { error: String(error) });
    }
  };

  onMount(() => {
    initIdentity().catch(() => {});
    if (turns().length > 0) {
      virtual.scrollToBottom();
    }
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    onCleanup(() => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    });
  });

  // Virtualized timeline, ported from sakti-code's message-timeline:
  // windowed rendering + measured sizes (pretext estimates corrected by
  // ResizeObserver) + intent-aware follow-to-bottom (150px threshold).
  const turns = () => session.store.turns;
  const virtual: VirtualListControls = createVirtualList<AiTurn>({
    estimateSize: (turn) =>
      estimateTurnHeight(turn, virtual.scrollElement()?.clientWidth ?? 360),
    follow: { threshold: 150 },
    getItemKey: (turn) => turn.id,
    items: turns,
    overscan: 4,
  });
  const visibleKeys = () => virtual.state().items.map((i) => i.key);
  const itemByKey = () => {
    const map = new Map<string, VirtualListItem>();
    for (const item of virtual.state().items) {
      map.set(item.key, item);
    }
    return map;
  };

  const send = async (question: string, opts?: { turnId?: string }) => {
    const trimmed = question.trim();
    if (!trimmed || busy()) {
      return;
    }
    const activeThreadId = threadId();
    if (!activeThreadId) {
      return;
    }
    log.info("assistant_send", { threadId: activeThreadId });
    await session.send(trimmed, activeThreadId, opts);
    inputRef?.focus();
  };

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    send(draft()).catch((error) => {
      log.error("assistant_send_unhandled", { error: String(error) });
    });
    setDraft("");
  };

  const canSend = () =>
    online() && !busy() && !!threadId() && draft().trim().length > 0;

  return (
    <SubPageShell backHref="/" backTo="/" title="Asisten AI">
      <div class="flex flex-1 flex-col overflow-hidden">
        <Show when={!online()}>
          <div
            class="bg-muted px-4 py-2 text-center text-muted-foreground text-xs"
            data-slot="assistant-offline-banner"
          >
            Asisten butuh internet. Jawaban tersimpan tetap bisa dibuka.
          </div>
        </Show>
        <Show when={identityError()}>
          <div
            class="bg-muted px-4 py-2 text-center text-destructive text-xs"
            data-slot="assistant-identity-error"
          >
            Gagal menyiapkan asisten.{" "}
            <button
              class="font-medium underline"
              data-testid="assistant-identity-retry"
              onClick={() => initIdentity().catch(() => {})}
              type="button"
            >
              Coba lagi
            </button>
          </div>
        </Show>

        <div
          aria-live="polite"
          class="scrollbar-none flex-1 overflow-y-auto"
          data-slot="assistant-thread"
          ref={virtual.setScrollElement}
          role="log"
        >
          <Show
            fallback={
              <div
                class="px-4 pt-8 text-center text-muted-foreground text-sm"
                data-slot="assistant-empty"
              >
                <p class="font-medium">Halo! 👋</p>
                <p>
                  Tanya apa saja tentang penjualan, stok, atau produk tokomu.
                </p>
              </div>
            }
            when={turns().length > 0}
          >
            <div
              style={{
                height: `${virtual.state().totalHeight}px`,
                position: "relative",
                width: "100%",
              }}
            >
              <For each={visibleKeys()}>
                {(key) => {
                  const item = () => itemByKey().get(key);
                  return (
                    <div
                      ref={(el: HTMLDivElement) => {
                        const i = item();
                        if (i) {
                          onCleanup(virtual.observeItem(el, i.index));
                        }
                      }}
                      style={{
                        left: 0,
                        "padding-bottom": "16px",
                        position: "absolute",
                        top: 0,
                        transform: `translateY(${item()?.start ?? 0}px)`,
                        width: "100%",
                      }}
                    >
                      <Show when={item()}>
                        {(i) => (
                          <Show when={turns()[i().index]}>
                            {(turn) => (
                              <div class="px-4">
                                <TurnView
                                  onRetry={(failedTurn) =>
                                    send(failedTurn.question, {
                                      turnId: failedTurn.id,
                                    }).catch(() => {})
                                  }
                                  turn={turn()}
                                />
                              </div>
                            )}
                          </Show>
                        )}
                      </Show>
                    </div>
                  );
                }}
              </For>
            </div>
          </Show>
        </div>

        <form
          class="flex shrink-0 items-center gap-2 border-border border-t px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          data-slot="assistant-input-row"
          onSubmit={handleSubmit}
        >
          <input
            class="h-10 flex-1 rounded-xl border border-input bg-background px-3 text-sm outline-none focus:border-primary"
            data-testid="assistant-input"
            disabled={busy()}
            onInput={(e) => setDraft(e.currentTarget.value)}
            placeholder={INPUT_PLACEHOLDER}
            ref={inputRef}
            value={draft()}
          />
          <button
            aria-label="Kirim"
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground disabled:cursor-not-allowed disabled:opacity-40"
            data-testid="assistant-send"
            disabled={!canSend()}
            type="submit"
          >
            <TbOutlineSend class="h-5 w-5" />
          </button>
        </form>
      </div>
    </SubPageShell>
  );
}
