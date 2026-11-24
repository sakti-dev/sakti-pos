import { createForm, Field, Form } from "@formisch/solid";
import { addPluginListener, invoke } from "@tauri-apps/api/core";
import dayjs from "dayjs";
import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import * as v from "valibot";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import { Button } from "~/components/ui/button";
import {
  activeSession,
  addBatch,
  type CookTimerBatchRow,
  type CookTimerSession,
  endSession,
  liftBatch,
  remainingMs,
  startSession,
  sweepStale,
} from "~/db/cook-timer";
import { parseTargetMs } from "~/lib/cooking/parse-target";
import { createLogger } from "~/lib/utils/logger";

const log = createLogger({ domain: "COOK_TIMER", module: "page" });

const TimerSchema = v.object({
  dishName: v.optional(v.string()),
  target: v.pipe(
    v.string(),
    v.nonEmpty("Isi target dulu — mis. 9, 50s, atau 1h30m"),
    v.check(
      (input) => parseTargetMs(input) !== null,
      "Format salah. Contoh: 9, 50s, 1h30m"
    )
  ),
});

/** Human text for the alarm body / chips — dayjs does all time formatting. */
function formatTarget(millis: number): string {
  if (millis < 60_000) {
    return `${Math.round(millis / 1000)} detik`;
  }
  return `${Math.round(millis / 60_000)} menit`;
}

function fmtRemaining(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.ceil(clamped / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export default function CookTimerPage() {
  const [session, setSession] = createSignal<CookTimerSession | null>(null);
  const [now, setNow] = createSignal(Date.now());
  const [confirmingEnd, setConfirmingEnd] = createSignal(false);
  const [targetDraft, setTargetDraft] = createSignal("");

  const timerForm = createForm({
    schema: TimerSchema,
    // Typo must be visible WHILE typing (product decision: 1g → inline error).
    validate: "input",
    revalidate: "input",
  });

  const refresh = async (): Promise<CookTimerSession | null> => {
    const current = await activeSession();
    setSession(current);
    syncCountdownNotif(current);
    return current;
  };

  /** One silent sticky notification whose chronometer ticks to the nearest batch. */
  const syncCountdownNotif = (current: CookTimerSession | null): void => {
    const nearest = current?.batches.find((batch) => batch.status === "active");
    if (!(current && nearest)) {
      invoke("plugin:cook-timer|clearCountdown").catch(() => {});
      return;
    }
    invoke("plugin:cook-timer|showCountdown", {
      nearestFireAtMillis: nearest.enteredAt + nearest.targetMillis,
      dishName: current.dishName,
      chipsJson: `${current.activeCount} batch aktif · target ${formatTarget(current.targetMillis)}`,
    }).catch(() => {});
  };

  const scheduleBatch = (batch: CookTimerBatchRow): void => {
    invoke("plugin:cook-timer|schedule", {
      batchId: batch.id,
      fireAtMillis: batch.enteredAt + batch.targetMillis,
      batchLabel: batch.label,
      bodyText: `Sudah ${formatTarget(batch.targetMillis)} dimasak (masuk ${dayjs(batch.enteredAt).format("HH:mm")})`,
    }).catch((error: unknown) => {
      log.error("schedule_failed", error, { batchId: batch.id });
    });
  };

  onMount(() => {
    (async () => {
      await sweepStale();
      try {
        const result = await invoke<{ batchIds: string[] }>(
          "plugin:cook-timer|drainLifts"
        );
        for (const batchId of result.batchIds) {
          await liftBatch(batchId);
          log.info("lift_from_notification", { batchId });
        }
      } catch (error) {
        log.warn("drain_lifts_failed", { error: String(error) });
      }
      await refresh();
      const unlisten = await addPluginListener<{ batchId: string }>(
        "cook-timer",
        "lifted",
        (event) => {
          liftBatch(event.batchId).then(() => {
            refresh().catch(() => {});
          });
        }
      );
      onCleanup(() => {
        unlisten.unregister().catch(() => {});
      });
    })();
    const interval = setInterval(() => setNow(Date.now()), 1000);
    onCleanup(() => clearInterval(interval));
  });

  const startTimer = (output: { dishName?: string; target: string }): void => {
    const targetMillis = parseTargetMs(output.target);
    if (targetMillis === null) {
      return;
    }
    const dishName = output.dishName?.trim() || "Masakan";
    (async () => {
      const batch = await startSession({ dishName, targetMillis });
      scheduleBatch(batch);
      await refresh();
      log.info("session_started", { dishName, targetMillis });
    })();
  };

  const handleAddBatch = (): void => {
    const current = session();
    if (!current) {
      return;
    }
    (async () => {
      const batch = await addBatch();
      scheduleBatch(batch);
      await refresh();
    })();
  };

  const handleLift = (batchId: string): void => {
    (async () => {
      await liftBatch(batchId);
      invoke("plugin:cook-timer|cancel", { batchId }).catch(() => {});
      await refresh();
    })();
  };

  const handleEndSession = (): void => {
    if (!confirmingEnd()) {
      setConfirmingEnd(true);
      return;
    }
    (async () => {
      await endSession();
      invoke("plugin:cook-timer|clearCountdown").catch(() => {});
      setConfirmingEnd(false);
      setSession(null);
      log.info("session_ended_by_user");
    })();
  };

  const batchState = (batch: CookTimerBatchRow): string => {
    const remaining = remainingMs(batch, now());
    if (remaining <= 0) {
      return "fired";
    }
    const progress = remaining / batch.targetMillis;
    if (progress <= 0.15) {
      return "near";
    }
    if (progress <= 0.5) {
      return "mid";
    }
    return "fresh";
  };

  const stateChip = (state: string): string => {
    if (state === "fired") {
      return "waktunya angkat";
    }
    if (state === "near") {
      return "hampir";
    }
    if (state === "mid") {
      return "separuh";
    }
    return "baru masuk";
  };

  const chipClass = (state: string): string => {
    if (state === "fired") {
      return "bg-red-100 text-red-700 font-semibold";
    }
    if (state === "near") {
      return "bg-orange-100 text-orange-700";
    }
    if (state === "mid") {
      return "bg-amber-100 text-amber-700";
    }
    return "bg-emerald-100 text-emerald-700";
  };

  return (
    <SubPageShell backHref="/cooking-recipe" title="Timer Batch">
      <Show
        fallback={
          <Form
            class="flex flex-col gap-4 p-4"
            data-testid="timer-setup"
            of={timerForm}
            onSubmit={(output) => startTimer(output)}
          >
            <Field of={timerForm} path={["dishName"]}>
              {(field) => (
                <label class="flex flex-col gap-1.5">
                  <span class="font-semibold text-muted-foreground text-sm">
                    Nama masakan{" "}
                    <span class="font-normal text-muted-foreground/70">
                      (opsional)
                    </span>
                  </span>
                  <input
                    {...field.props}
                    class="rounded-xl border border-input bg-background px-3.5 py-3 text-sm outline-none focus:border-primary"
                    data-testid="timer-dish-name"
                    placeholder="Mis. Goreng Ayam"
                    value={field.input}
                  />
                </label>
              )}
            </Field>

            <Field of={timerForm} path={["target"]}>
              {(field) => (
                <label class="flex flex-col gap-1.5">
                  <span class="font-semibold text-muted-foreground text-sm">
                    Target per batch
                  </span>
                  <input
                    {...field.props}
                    class="rounded-xl border border-input bg-background px-3.5 py-3 text-sm outline-none focus:border-primary"
                    data-testid="timer-target"
                    onInput={(event) => {
                      field.props.onInput(event);
                      setTargetDraft(event.currentTarget.value);
                    }}
                    placeholder="Mis. 9 atau 9m atau 1h30m"
                    value={field.input}
                  />
                  <Show when={field.errors}>
                    {(errors) => (
                      <span
                        class="font-medium text-destructive text-xs"
                        data-testid="timer-target-error"
                      >
                        {errors()[0]}
                      </span>
                    )}
                  </Show>
                </label>
              )}
            </Field>

            <Button
              class="w-full"
              data-testid="timer-start"
              disabled={parseTargetMs(targetDraft()) === null}
              type="submit"
            >
              Mulai timer
            </Button>
          </Form>
        }
        when={session()}
      >
        {(sessionData) => (
          <div class="flex flex-col gap-3 p-4">
            <div
              class="rounded-2xl border border-border bg-card p-4"
              data-testid="timer-session-card"
            >
              <div class="flex items-center justify-between">
                <span class="font-bold text-base">
                  🍳 {sessionData().dishName}
                </span>
                <span class="rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-700 text-xs">
                  {formatTarget(sessionData().targetMillis)} / batch
                </span>
              </div>
              <p class="mt-1 text-muted-foreground text-xs">
                {sessionData().activeCount} batch dimasak
                <Show when={sessionData().liftedCount > 0}>
                  <span> · {sessionData().liftedCount} sudah diangkat</span>
                </Show>
              </p>
            </div>

            <button
              class="rounded-2xl border-2 border-primary border-dashed bg-primary/5 py-4 font-bold text-primary text-sm"
              data-testid="timer-add-batch"
              onClick={handleAddBatch}
              type="button"
            >
              ＋ Tambah batch
            </button>

            <div class="flex flex-col gap-2.5">
              <For each={sessionData().batches}>
                {(batch) => {
                  const state = batchState(batch);
                  const isLifted = batch.status !== "active";
                  const remaining = remainingMs(batch, now());
                  return (
                    <div
                      class="flex items-center gap-3.5 rounded-2xl border border-border p-3.5"
                      classList={{
                        "border-red-200 bg-red-50": state === "fired",
                        "opacity-70": isLifted,
                      }}
                      data-testid={`timer-batch-${batch.id}`}
                    >
                      <div
                        class="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full font-bold text-sm tabular-nums"
                        classList={{
                          "text-red-700": state === "fired",
                          "text-amber-700": state !== "fired" && !isLifted,
                          "text-muted-foreground": isLifted,
                        }}
                        data-testid={`timer-countdown-${batch.id}`}
                      >
                        {isLifted ? "✓" : fmtRemaining(remaining)}
                      </div>
                      <div class="min-w-0 flex-1">
                        <p class="font-bold text-sm">{batch.label}</p>
                        <p class="mt-0.5 text-muted-foreground text-xs">
                          <Show
                            fallback={
                              <>
                                masuk {dayjs(batch.enteredAt).format("HH:mm")}
                              </>
                            }
                            when={isLifted}
                          >
                            diangkat{" "}
                            {dayjs(batch.liftedAt ?? Date.now()).format(
                              "HH:mm"
                            )}
                          </Show>
                        </p>
                      </div>
                      <Show
                        fallback={
                          <span
                            class={`rounded-full px-2.5 py-1 font-semibold text-xs ${isLifted ? "bg-muted text-muted-foreground" : chipClass(state)}`}
                            data-testid={`timer-state-${batch.id}`}
                          >
                            {isLifted ? "selesai" : stateChip(state)}
                          </span>
                        }
                        when={state === "fired" && !isLifted}
                      >
                        <button
                          class="rounded-xl bg-red-600 px-3.5 py-2 font-bold text-white text-xs shadow-md shadow-red-600/25"
                          data-testid={`timer-lift-${batch.id}`}
                          onClick={() => handleLift(batch.id)}
                          type="button"
                        >
                          ✓ Diangkat
                        </button>
                      </Show>
                    </div>
                  );
                }}
              </For>
            </div>

            <Show when={confirmingEnd()}>
              <p
                class="text-center text-muted-foreground text-xs"
                data-testid="timer-end-summary"
              >
                Selesai memasak {sessionData().dishName} —{" "}
                {sessionData().batches.length} batch total. Tap lagi untuk
                konfirmasi.
              </p>
            </Show>

            <button
              class="rounded-2xl border border-border bg-background py-3.5 font-semibold text-muted-foreground text-sm"
              data-testid="timer-end-session"
              onClick={handleEndSession}
              type="button"
            >
              {confirmingEnd()
                ? "Tap lagi: hapus semua data sesi"
                : "Sesi selesai"}
            </button>
          </div>
        )}
      </Show>
    </SubPageShell>
  );
}
