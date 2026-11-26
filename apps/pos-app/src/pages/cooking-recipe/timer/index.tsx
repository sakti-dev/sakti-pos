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
  endSession,
  liftBatch,
  remainingMs,
  startSession,
  sweepStale,
} from "~/db/cook-timer";
import { parseTargetMs } from "~/lib/cooking/parse-target";
import { createTimerStore } from "~/lib/cooking/timer-store";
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

/**
 * One batch card. ALL state reads go through accessors called inside the JSX
 * expressions — the per-second `now` tick re-evaluates exactly these text
 * nodes without remounting the card. Never hoist a signal read into a plain
 * const here: a const captured before JSX kills the reactivity (that was the
 * "static countdown" bug).
 */
function BatchCard(props: {
  batch: CookTimerBatchRow;
  now: () => number;
  onLift: (batchId: string) => void;
}) {
  const remaining = () => remainingMs(props.batch, props.now());
  const isLifted = () => props.batch.status !== "active";
  const fired = () => !isLifted() && remaining() <= 0;
  const state = () => {
    const progress = remaining() / props.batch.targetMillis;
    if (fired()) {
      return "waktunya angkat";
    }
    if (progress <= 0.15) {
      return "hampir";
    }
    if (progress <= 0.5) {
      return "separuh";
    }
    return "baru masuk";
  };
  const chipClass = () => {
    if (fired()) {
      return "bg-red-100 text-red-900 font-semibold dark:bg-red-950 dark:text-red-200";
    }
    if (isLifted()) {
      return "bg-muted text-muted-foreground";
    }
    const progress = remaining() / props.batch.targetMillis;
    if (progress <= 0.15) {
      return "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200";
    }
    if (progress <= 0.5) {
      return "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200";
    }
    return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200";
  };

  return (
    <div
      class="flex items-center gap-3.5 rounded-2xl border border-border bg-card p-3.5"
      classList={{
        "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/60":
          fired(),
        "bg-muted/40": isLifted(),
      }}
      data-testid={`timer-batch-${props.batch.id}`}
    >
      <div
        class="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full font-bold text-sm tabular-nums"
        classList={{
          "text-red-700 dark:text-red-300": fired(),
          "text-emerald-600 dark:text-emerald-400": isLifted(),
          "text-amber-700 dark:text-amber-300": !(fired() || isLifted()),
        }}
        data-testid={`timer-countdown-${props.batch.id}`}
      >
        {isLifted() ? "✓" : fmtRemaining(remaining())}
      </div>
      <div class="min-w-0 flex-1">
        <p class="font-bold text-sm">{props.batch.label}</p>
        <p class="mt-0.5 text-muted-foreground text-xs">
          <Show
            fallback={<>masuk {dayjs(props.batch.enteredAt).format("HH:mm")}</>}
            when={isLifted()}
          >
            diangkat {dayjs(props.batch.liftedAt ?? Date.now()).format("HH:mm")}
          </Show>
        </p>
      </div>
      <Show
        fallback={
          <span
            class={`rounded-full px-2.5 py-1 font-semibold text-xs ${chipClass()}`}
            data-testid={`timer-state-${props.batch.id}`}
          >
            {isLifted() ? "selesai" : state()}
          </span>
        }
        when={fired()}
      >
        <button
          class="rounded-xl bg-red-600 px-3.5 py-2 font-bold text-white text-xs shadow-md shadow-red-600/25"
          data-testid={`timer-lift-${props.batch.id}`}
          onClick={() => props.onLift(props.batch.id)}
          type="button"
        >
          ✓ Diangkat
        </button>
      </Show>
    </div>
  );
}

export default function CookTimerPage() {
  const timer = createTimerStore();
  const [now, setNow] = createSignal(Date.now());
  const [confirmingEnd, setConfirmingEnd] = createSignal(false);
  const [targetDraft, setTargetDraft] = createSignal("");

  const timerForm = createForm({
    schema: TimerSchema,
    // Typo must be visible WHILE typing (product decision: 1g → inline error).
    validate: "input",
    revalidate: "input",
  });

  const running = () => timer.state.meta !== null;
  const activeBatches = () =>
    timer.state.batches.filter((batch) => batch.status === "active");
  const liftedBatches = () =>
    timer.state.batches
      .filter((batch) => batch.status !== "active")
      .sort((a, b) => (a.liftedAt ?? 0) - (b.liftedAt ?? 0));

  /** One silent sticky notification whose chronometer ticks to the nearest batch. */
  const syncCountdownNotif = (): void => {
    const meta = timer.state.meta;
    const nearest = activeBatches().at(0);
    if (!(meta && nearest)) {
      invoke("plugin:cook-timer|clearCountdown").catch(() => {});
      return;
    }
    invoke("plugin:cook-timer|showCountdown", {
      nearestFireAtMillis: nearest.enteredAt + nearest.targetMillis,
      dishName: meta.dishName,
      chipsJson: `${activeBatches().length} batch aktif · target ${formatTarget(meta.targetMillis)}`,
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
        log.info("lifts_drained", { batchIds: result.batchIds });
        for (const batchId of result.batchIds) {
          await liftBatch(batchId);
          log.info("lift_from_notification", { batchId });
        }
      } catch (error) {
        log.warn("drain_lifts_failed", { error: String(error) });
      }
      const session = await activeSession();
      if (session) {
        timer.actions.restore(
          { dishName: session.dishName, targetMillis: session.targetMillis },
          session.batches
        );
        syncCountdownNotif();
        log.info("session_restored", {
          dishName: session.dishName,
          batchCount: session.batches.length,
        });
      } else {
        log.info("no_session_in_db");
      }
      const unlisten = await addPluginListener<{ batchId: string }>(
        "cook-timer",
        "lifted",
        (event) => {
          log.info("lifted_event_received", { batchId: event.batchId });
          liftBatch(event.batchId).then(() => {
            timer.actions.markLifted(event.batchId, Date.now());
            syncCountdownNotif();
            log.info("lifted_event_applied", { batchId: event.batchId });
          });
        }
      );
      log.info("lift_listener_registered");
      onCleanup(() => {
        unlisten.unregister().catch(() => {});
      });
    })().catch((error: unknown) => {
      // registerListener denial lands here — without this log the listener
      // dies silently and notification lifts never reach the UI.
      log.error("lift_listener_failed", error);
    });
    const interval = setInterval(() => setNow(Date.now()), 1000);
    onCleanup(() => clearInterval(interval));
  });

  const startTimer = (output: { dishName?: string; target: string }): void => {
    const targetMillis = parseTargetMs(output.target);
    if (targetMillis === null) {
      return;
    }
    const dishName = output.dishName?.trim() || "Masakan";
    // No DB write here — the oil is still heating. Batch 1 only exists once
    // the cook taps Tambah batch.
    timer.actions.prepareSession({ dishName, targetMillis });
    log.info("session_prepared", { dishName, targetMillis });
  };

  const handleAddBatch = (): void => {
    const meta = timer.state.meta;
    if (!meta) {
      return;
    }
    (async () => {
      // First batch creates the session rows; later batches append.
      const hasRows = timer.state.batches.length > 0;
      const batch = hasRows ? await addBatch() : await startSession(meta);
      scheduleBatch(batch);
      timer.actions.addBatch(batch);
      syncCountdownNotif();
    })();
  };

  const handleLift = (batchId: string): void => {
    (async () => {
      const liftedAt = Date.now();
      await liftBatch(batchId, liftedAt);
      invoke("plugin:cook-timer|cancel", { batchId }).catch(() => {});
      timer.actions.markLifted(batchId, liftedAt);
      syncCountdownNotif();
    })();
  };

  const handleEndSession = (): void => {
    if (!confirmingEnd()) {
      setConfirmingEnd(true);
      return;
    }
    (async () => {
      const total = timer.state.batches.length;
      // Cancel every still-active batch alarm BEFORE wiping rows — otherwise
      // the exact alarm fires later for a session that no longer exists.
      for (const batch of timer.state.batches) {
        if (batch.status === "active") {
          invoke("plugin:cook-timer|cancel", { batchId: batch.id }).catch(
            () => {}
          );
        }
      }
      await endSession();
      invoke("plugin:cook-timer|clearCountdown").catch(() => {});
      setConfirmingEnd(false);
      timer.actions.clearSession();
      log.info("session_ended_by_user", { total });
    })();
  };

  return (
    <SubPageShell
      backHref="/cooking-recipe"
      backTo="/cooking-recipe"
      title="Timer Batch"
    >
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
                    classList={{
                      "border-destructive bg-destructive/5": Boolean(
                        field.errors
                      ),
                    }}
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
        when={running()}
      >
        <div class="flex flex-col gap-3 p-4">
          <div
            class="rounded-2xl border border-border bg-card p-4"
            data-testid="timer-session-card"
          >
            <div class="flex items-center justify-between">
              <span class="font-bold text-base">
                🍳 {timer.state.meta?.dishName}
              </span>
              <span class="rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-700 text-xs">
                {formatTarget(timer.state.meta?.targetMillis ?? 0)} / batch
              </span>
            </div>
            <p class="mt-1 text-muted-foreground text-xs">
              {activeBatches().length} batch dimasak
              <Show when={liftedBatches().length > 0}>
                <span> · {liftedBatches().length} sudah diangkat</span>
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
            <For each={[...activeBatches(), ...liftedBatches()]}>
              {(batch) => (
                <BatchCard batch={batch} now={now} onLift={handleLift} />
              )}
            </For>
            <Show when={activeBatches().length === 0}>
              <p
                class="text-center text-muted-foreground text-xs"
                data-testid="timer-empty-hint"
              >
                Belum ada batch di {timer.state.meta?.dishName.toLowerCase()}.
                Tap Tambah batch saat siap.
              </p>
            </Show>
          </div>

          <Show when={confirmingEnd()}>
            <p
              class="text-center text-muted-foreground text-xs"
              data-testid="timer-end-summary"
            >
              Selesai memasak {timer.state.meta?.dishName} —{" "}
              {timer.state.batches.length} batch total. Tap lagi untuk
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
      </Show>
    </SubPageShell>
  );
}
