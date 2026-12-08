import { createSignal, For, Show } from "solid-js";
import { CheckIcon, ChevronDownIcon, XCloseIcon } from "~/assets";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
} from "~/components/ui/adaptive-dialog";
import { cn } from "~/lib/utils";
import {
  dateInputValue,
  type Period,
  type PeriodKind,
  periodFromDateInputs,
  rangeLabel,
} from "./period";

/** Trigger label for the current period. */
export const periodTriggerLabel = (period: Period): string => {
  if (period.kind === "today") {
    return "Hari ini";
  }
  if (period.kind === "7d") {
    return "7 hari";
  }
  if (period.kind === "30d") {
    return "30 hari";
  }
  return rangeLabel(period.from, period.to);
};

interface PeriodSelectProps {
  readonly class?: string;
  readonly label?: string;
  readonly onPickCustom: () => void;
  readonly onSelectPreset: (kind: Exclude<PeriodKind, "custom">) => void;
  readonly period: Period;
}

/**
 * Select-look trigger that opens a drawer of period options. Picking a
 * preset applies it immediately; "Rentang tanggal kustom" hands control
 * back to the page to swap this control out for the date inputs.
 */
export const PeriodSelect = (props: PeriodSelectProps) => {
  const [open, setOpen] = createSignal(false);
  const dialogLabel = () => props.label ?? "Periode laporan";

  const options: {
    kind: PeriodKind;
    label: string;
    select: () => void;
  }[] = [
    {
      kind: "today",
      label: "Hari ini",
      select: () => props.onSelectPreset("today"),
    },
    {
      kind: "7d",
      label: "7 hari",
      select: () => props.onSelectPreset("7d"),
    },
    {
      kind: "30d",
      label: "30 hari",
      select: () => props.onSelectPreset("30d"),
    },
    {
      kind: "custom",
      label: "Rentang tanggal kustom",
      select: () => props.onPickCustom(),
    },
  ];

  return (
    <AdaptiveDialog onOpenChange={setOpen} open={open()}>
      <button
        aria-label={dialogLabel()}
        class={cn(
          "flex h-11 w-44 items-center justify-between rounded-sm border-2 border-input bg-background px-3 font-sans text-body-sm outline-none transition-colors duration-standard ease-standard",
          "hover:border-primary/50 dark:hover:border-accent/50",
          props.class
        )}
        onClick={() => setOpen(true)}
        type="button"
      >
        <span class="text-foreground">{periodTriggerLabel(props.period)}</span>
        <ChevronDownIcon class="size-4 shrink-0 text-muted-foreground" />
      </button>

      <AdaptiveDialogContent class="max-w-md">
        <AdaptiveDialogHeader>
          <AdaptiveDialogTitle>{dialogLabel()}</AdaptiveDialogTitle>
        </AdaptiveDialogHeader>

        <div class="scrollbar-none grow divide-y divide-border overflow-y-auto">
          <For each={options}>
            {(option) => (
              <button
                class="flex w-full items-center justify-between px-3 py-3 text-left transition-colors hover:bg-muted"
                onClick={() => {
                  option.select();
                  setOpen(false);
                }}
                type="button"
              >
                <span class="text-body-sm text-foreground">{option.label}</span>
                <Show when={props.period.kind === option.kind}>
                  <CheckIcon class="size-4 shrink-0 text-primary" />
                </Show>
              </button>
            )}
          </For>
        </div>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
};

interface CustomRangeRowProps {
  readonly class?: string;
  readonly from: string;
  /** Both inputs valid (end inclusive) → apply the new range. */
  readonly onApply: (from: string, to: string) => void;
  readonly onReset: () => void;
  readonly to: string;
}

/**
 * Custom-range edit row: start + end date inputs (native pickers) and an X
 * that resets the period back to Hari ini. Shown in place of PeriodSelect
 * while the period is custom.
 */
export const CustomRangeRow = (props: CustomRangeRowProps) => (
  <div class={cn("flex items-center gap-2", props.class)}>
    <input
      aria-label="Tanggal mulai"
      class="h-12 min-w-0 flex-1 rounded-sm border-2 border-input bg-background px-3.5 font-sans text-body-sm text-foreground outline-none transition-colors duration-standard ease-standard focus:border-primary"
      onChange={(e) => {
        const next = periodFromDateInputs(e.currentTarget.value, props.to);
        if (next) {
          props.onApply(next.from, next.to);
        }
      }}
      type="date"
      value={dateInputValue(props.from)}
    />
    <span class="shrink-0 text-caption-sm text-muted-foreground">–</span>
    <input
      aria-label="Tanggal akhir"
      class="h-12 min-w-0 flex-1 rounded-sm border-2 border-input bg-background px-3.5 font-sans text-body-sm text-foreground outline-none transition-colors duration-standard ease-standard focus:border-primary"
      onChange={(e) => {
        const next = periodFromDateInputs(props.from, e.currentTarget.value);
        if (next) {
          props.onApply(next.from, next.to);
        }
      }}
      type="date"
      value={dateInputValue(props.to)}
    />
    <button
      aria-label="Reset periode ke hari ini"
      class="grid size-12 shrink-0 place-items-center rounded-sm border-2 border-input bg-background text-muted-foreground transition-colors duration-150 hover:border-primary/40 hover:text-foreground"
      onClick={() => props.onReset()}
      type="button"
    >
      <XCloseIcon class="size-5" />
    </button>
  </div>
);
