import {
  type Accessor,
  createContext,
  createEffect,
  createSignal,
  For,
  type JSX,
  Show,
  useContext,
} from "solid-js";
import { CheckIcon, ChevronDownIcon, PlusIcon } from "~/assets";
import { SearchBar } from "~/components/search-bar";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
} from "~/components/ui/adaptive-dialog";
import { cn, createLogger } from "~/lib/utils";

const logger = createLogger({ domain: "POS", module: "picker" });

export interface PickerOption {
  readonly label: string;
  /** Quiet suffix inside the row, e.g. "· 3 opsi". */
  readonly meta?: string;
  readonly value: string;
}

interface PickerContextValue {
  canCreate: Accessor<boolean>;
  creating: Accessor<boolean>;
  filtered: Accessor<PickerOption[]>;
  handleCreate: () => void;
  handleSelect: (value: string) => void;
  isSelected: (value: string) => boolean;
  open: Accessor<boolean>;
  query: Accessor<string>;
  setOpen: (value: boolean) => void;
  setQuery: (value: string) => void;
  title: string;
  triggerLabel: Accessor<string>;
}

const PickerContext = createContext<PickerContextValue>();

export function usePickerFieldContext(): PickerContextValue {
  const ctx = useContext(PickerContext);
  if (!ctx) {
    throw new Error("PickerField parts must be used inside <PickerFieldRoot>");
  }
  return ctx;
}

/* ── Compound root: owns state, renders the sheet ──────────────────── */

interface PickerFieldRootProps {
  readonly children: JSX.Element;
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
  /** Single mode. */
  readonly value?: string;
}

export function PickerFieldRoot(props: PickerFieldRootProps) {
  const [open, setOpen] = createSignal(false);
  const [query, setQuery] = createSignal("");
  const [creating, setCreating] = createSignal(false);
  /** Label of an inline-created option that isn't in `options` (yet). */
  const [createdLabel, setCreatedLabel] = createSignal<{
    label: string;
    value: string;
  } | null>(null);

  const isMulti = () => props.multiple === true;

  /** Single mode: the selected option — or the inline-created label. */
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

  const triggerLabel = () => {
    if (isMulti()) {
      const names = selectedOptions().map((o) => o.label);
      return names.length > 0 ? names.join(", ") : (props.placeholder ?? "");
    }
    return selected()?.label ?? props.placeholder ?? "";
  };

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
    logger.info("picker_create_started", {
      label,
      mode: props.onCreateNavigate ? "navigate" : "inline",
    });
    if (props.onCreateNavigate) {
      // Creation happens on a dedicated page — hand off and close here.
      logger.info("picker_create_navigating", { label });
      props.onCreateNavigate(label);
      setOpen(false);
      setQuery("");
      return;
    }
    if (!props.onCreate) {
      return;
    }
    setCreating(true);
    try {
      const result = props.onCreate(label);
      const newValue = result instanceof Promise ? await result : result;
      setCreatedLabel({ label, value: newValue });
      handleSelect(newValue);
    } finally {
      setCreating(false);
    }
  };

  const context: PickerContextValue = {
    canCreate,
    creating,
    filtered,
    handleCreate: () => void handleCreate(),
    handleSelect,
    isSelected,
    open,
    query,
    setOpen: (value) => setOpen(value),
    setQuery: (value) => setQuery(value),
    title: props.title,
    triggerLabel,
  };

  return (
    <PickerContext.Provider value={context}>
      <AdaptiveDialog
        onOpenChange={setOpen}
        open={open()}
        snapPoints={[0, 0.6, 1]}
      >
        {props.children}
      </AdaptiveDialog>
    </PickerContext.Provider>
  );
}

/* ── Compound parts ────────────────────────────────────────────────── */

/** Trigger. `isSelect` true (default) = dropdown-select look: field-styled
    button + chevron, label from children or the context. False = fully
    custom: children render as-is, only the open wiring is provided. */
export function PickerFieldTrigger(props: {
  readonly children?: JSX.Element;
  readonly class?: string;
  readonly isSelect?: boolean;
}) {
  const ctx = usePickerFieldContext();
  return (
    <Show
      fallback={
        <span
          class={cn("block w-full cursor-pointer", props.class)}
          onClick={() => ctx.setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              ctx.setOpen(true);
            }
          }}
          role="button"
          tabindex={0}
        >
          {props.children}
        </span>
      }
      when={props.isSelect !== false}
    >
      <button
        class={cn(
          "flex h-12 w-full items-center justify-between rounded-sm border-2 border-input bg-background px-3.5 font-sans text-body-sm outline-none transition-colors duration-standard ease-standard",
          "hover:border-primary/50 dark:hover:border-accent/50",
          props.class
        )}
        onClick={() => ctx.setOpen(true)}
        type="button"
      >
        <span
          class={cn(
            "truncate",
            ctx.triggerLabel() ? "text-foreground" : "text-muted-foreground"
          )}
        >
          {props.children ?? ctx.triggerLabel()}
        </span>
        <ChevronDownIcon class="size-4 shrink-0 text-muted-foreground" />
      </button>
    </Show>
  );
}

/** Dialog content shell: title + search + scrollable list. */
export function PickerFieldContent(props: {
  readonly children: JSX.Element;
  readonly title: string;
}) {
  const ctx = usePickerFieldContext();
  let searchInput: HTMLInputElement | undefined;

  /* Focus trap is off for this sheet (its containment refocus pops the
     Android keyboard back open on close), so the open-time focus on the
     search field is ours. */
  createEffect(() => {
    if (ctx.open()) {
      requestAnimationFrame(() => searchInput?.focus());
    }
  });

  return (
    <AdaptiveDialogContent class="max-w-md">
      <AdaptiveDialogHeader>
        <AdaptiveDialogTitle>{props.title}</AdaptiveDialogTitle>
      </AdaptiveDialogHeader>
      <SearchBar
        mode="full"
        onInput={ctx.setQuery}
        placeholder="Cari..."
        ref={(el) => {
          searchInput = el;
        }}
        value={ctx.query()}
      />
      <div class="scrollbar-none grow divide-y divide-border overflow-y-auto">
        {props.children}
      </div>
    </AdaptiveDialogContent>
  );
}

/** The `Buat "query"` row — visible only while creation applies. */
export function PickerFieldCreateOption() {
  const ctx = usePickerFieldContext();
  return (
    <Show when={ctx.canCreate()}>
      <button
        class="flex w-full items-center gap-2.5 px-3 py-3 text-left transition-colors hover:bg-muted disabled:opacity-50"
        disabled={ctx.creating()}
        onClick={() => {
          logger.info("picker_create_clicked", { query: ctx.query().trim() });
          ctx.handleCreate();
        }}
        type="button"
      >
        <span class="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
          <PlusIcon class="size-4" />
        </span>
        <span class="text-body-sm text-muted-foreground">
          Buat{" "}
          <span class="font-medium text-foreground">
            &ldquo;{ctx.query().trim()}&rdquo;
          </span>
        </span>
      </button>
    </Show>
  );
}

/** Option rows: tap to select (single) or attach (multi). */
export function PickerFieldOptions() {
  const ctx = usePickerFieldContext();
  return (
    <For each={ctx.filtered()}>
      {(option) => (
        <button
          class="flex w-full items-center justify-between px-3 py-3 text-left transition-colors hover:bg-muted"
          onClick={() => ctx.handleSelect(option.value)}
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
          <Show when={ctx.isSelected(option.value)}>
            <CheckIcon class="size-4 shrink-0 text-primary" />
          </Show>
        </button>
      )}
    </For>
  );
}

/** "Tidak ditemukan" row. */
export function PickerFieldEmpty() {
  const ctx = usePickerFieldContext();
  return (
    <Show when={ctx.filtered().length === 0 && !ctx.canCreate()}>
      <div class="flex items-center justify-center px-3 py-8">
        <span class="text-body-sm text-muted-foreground">Tidak ditemukan</span>
      </div>
    </Show>
  );
}

/* ── Single-select field (legacy API, composed from the parts) ─────── */

interface PickerFieldProps {
  readonly class?: string;
  /** Single mode. */
  readonly onChange?: (value: string) => void;
  /** Inline creation: returns the new id, which becomes the selection. */
  readonly onCreate?: (query: string) => Promise<string> | string;
  readonly options: PickerOption[];
  readonly placeholder?: string;
  readonly title: string;
  /** Single mode. */
  readonly value?: string;
}

export function PickerField(props: PickerFieldProps) {
  return (
    <PickerFieldRoot
      onChange={props.onChange}
      onCreate={props.onCreate}
      options={props.options}
      placeholder={props.placeholder}
      title={props.title}
      value={props.value}
    >
      <PickerFieldTrigger class={props.class} />
      <PickerFieldContent title={props.title}>
        <PickerFieldCreateOption />
        <PickerFieldOptions />
        <PickerFieldEmpty />
      </PickerFieldContent>
    </PickerFieldRoot>
  );
}
