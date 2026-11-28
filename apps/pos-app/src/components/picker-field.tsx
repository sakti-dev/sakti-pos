import { createEffect, createSignal, For, Show } from "solid-js";
import { CheckIcon, ChevronDownIcon, PlusIcon } from "~/assets";
import { SearchBar } from "~/components/search-bar";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
} from "~/components/ui/adaptive-dialog";
import { cn } from "~/lib/utils";

export interface PickerOption {
  readonly label: string;
  /** Quiet suffix inside the row, e.g. "· 3 opsi". */
  readonly meta?: string;
  readonly value: string;
}

interface PickerFieldProps {
  readonly class?: string;
  /** Multi-select: rows toggle attach and the sheet stays open. */
  readonly multiple?: boolean;
  /** Single mode. */
  readonly onChange?: (value: string) => void;
  /** Inline creation: returns the new id, which becomes the selection. */
  readonly onCreate?: (query: string) => Promise<string> | string;
  /** Multi mode creation is a redirect (e.g. to a full form page). */
  readonly onCreateNavigate?: (query: string) => void;
  /** Multi mode: attach/detach without closing the sheet. */
  readonly onToggle?: (value: string) => void;
  readonly options: PickerOption[];
  readonly placeholder?: string;
  /** Multi mode: currently attached ids. */
  readonly selectedValues?: readonly string[];
  readonly title: string;
  readonly value?: string;
}

export function PickerField(props: PickerFieldProps) {
  const [open, setOpen] = createSignal(false);
  const [query, setQuery] = createSignal("");
  const [creating, setCreating] = createSignal(false);
  /** Label of an inline-created option that isn't in `options` (yet). */
  const [createdLabel, setCreatedLabel] = createSignal<{
    label: string;
    value: string;
  } | null>(null);
  let searchInput: HTMLInputElement | undefined;

  /* Focus trap is off for this sheet (its containment refocus pops the
     Android keyboard back open on close), so the open-time focus on the
     search field is ours. */
  createEffect(() => {
    if (open()) {
      requestAnimationFrame(() => searchInput?.focus());
    }
  });

  const isMulti = () => props.multiple === true;

  /** Selected option — or the inline-created label — or the raw value. */
  const selected = (): PickerOption | undefined => {
    const match = props.options.find((o) => o.value === props.value);
    if (match) {
      return match;
    }
    const created = createdLabel();
    if (created && created.value === props.value) {
      return created;
    }
    return props.value ? { label: props.value, value: props.value } : undefined;
  };

  /** Multi mode: attached options, in `options` order. */
  const selectedOptions = (): PickerOption[] =>
    props.options.filter((o) => props.selectedValues?.includes(o.value));

  const filtered = () => {
    const q = query().toLowerCase().trim();
    if (!q) {
      return props.options;
    }
    return props.options.filter((o) => o.label.toLowerCase().includes(q));
  };

  const canCreate = () => {
    if (!(query().trim() && (props.onCreate || props.onCreateNavigate))) {
      return false;
    }
    return !props.options.some(
      (o) => o.label.toLowerCase() === query().trim().toLowerCase()
    );
  };

  const isSelected = (value: string) =>
    isMulti()
      ? (props.selectedValues?.includes(value) ?? false)
      : props.value === value;

  const handleSelect = (value: string) => {
    if (isMulti()) {
      props.onToggle?.(value);
      return; // sheet stays open — multiple picks per open
    }
    if (createdLabel()?.value !== value) {
      setCreatedLabel(null);
    }
    props.onChange?.(value);
    setOpen(false);
    setQuery("");
  };

  const handleCreate = async () => {
    if (creating()) {
      return;
    }
    const label = query().trim();
    try {
      setCreating(true);
      if (props.onCreateNavigate) {
        // Creation happens on a dedicated page — hand off and close here.
        props.onCreateNavigate(label);
        setOpen(false);
        setQuery("");
        return;
      }
      const result = props.onCreate!(label);
      const newValue = result instanceof Promise ? await result : result;
      setCreatedLabel({ label, value: newValue });
      handleSelect(newValue);
    } finally {
      setCreating(false);
    }
  };

  const triggerLabel = () => {
    if (isMulti()) {
      const names = selectedOptions().map((o) => o.label);
      return names.length > 0 ? names.join(", ") : props.placeholder;
    }
    return selected()?.label ?? props.placeholder;
  };

  return (
    <AdaptiveDialog
      onOpenChange={setOpen}
      open={open()}
      snapPoints={[0, 0.6, 1]}
    >
      <button
        class={cn(
          "flex h-12 w-full items-center justify-between rounded-sm border-2 border-input bg-background px-3.5 font-sans text-body-sm outline-none transition-colors duration-standard ease-standard",
          "hover:border-primary/50 dark:hover:border-accent/50",
          props.class
        )}
        onClick={() => setOpen(true)}
        type="button"
      >
        <span
          class={cn(
            "truncate",
            triggerLabel() ? "text-foreground" : "text-muted-foreground"
          )}
        >
          {triggerLabel()}
        </span>
        <ChevronDownIcon class="size-4 shrink-0 text-muted-foreground" />
      </button>

      <AdaptiveDialogContent class="max-w-md">
        <AdaptiveDialogHeader>
          <AdaptiveDialogTitle>{props.title}</AdaptiveDialogTitle>
        </AdaptiveDialogHeader>

        <SearchBar
          mode="full"
          onInput={setQuery}
          placeholder="Cari..."
          ref={(el) => {
            searchInput = el;
          }}
          value={query()}
        />

        <div class="scrollbar-none grow divide-y divide-border overflow-y-auto">
          {/* ── Create new ── */}
          <Show when={canCreate()}>
            <button
              class="flex w-full items-center gap-2.5 px-3 py-3 text-left transition-colors hover:bg-muted disabled:opacity-50"
              disabled={creating()}
              onClick={() => void handleCreate()}
              type="button"
            >
              <span class="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                <PlusIcon class="size-4" />
              </span>
              <span class="text-body-sm text-muted-foreground">
                Buat{" "}
                <span class="font-medium text-foreground">
                  &ldquo;{query().trim()}&rdquo;
                </span>
              </span>
            </button>
          </Show>

          {/* ── Options ── */}
          <For each={filtered()}>
            {(option) => (
              <button
                class="flex w-full items-center justify-between px-3 py-3 text-left transition-colors hover:bg-muted"
                onClick={() => handleSelect(option.value)}
                type="button"
              >
                <span class="text-body-sm text-foreground">
                  {option.label}
                  <Show when={option.meta}>
                    <span class="ml-1.5 text-caption-sm text-faint-foreground">
                      {option.meta}
                    </span>
                  </Show>
                </span>
                <Show when={isSelected(option.value)}>
                  <CheckIcon class="size-4 shrink-0 text-primary" />
                </Show>
              </button>
            )}
          </For>

          {/* ── Empty state (no results, no create) ── */}
          <Show when={filtered().length === 0 && !canCreate()}>
            <div class="flex items-center justify-center px-3 py-8">
              <span class="text-body-sm text-muted-foreground">
                Tidak ditemukan
              </span>
            </div>
          </Show>
        </div>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
