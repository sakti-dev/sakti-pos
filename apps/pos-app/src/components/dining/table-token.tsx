import { type JSX, Show } from "solid-js";

/** A styled table token for the dining canvases — the visual from the
 *  approved design: filled core with the number, chair stubs on the
 *  sides, theme-variable colors (light/dark adapt automatically). */
export type TableShape = "circle" | "rect" | "rect_portrait";

export interface TableTokenProps {
  readonly label: string;
  readonly onClick?: () => void;
  readonly onPointerDown?: (event: PointerEvent) => void;
  readonly selected?: boolean;
  readonly shape: TableShape;
  /** empty (dashed) | neutral (filled, editor) | occupied (success) |
      bill (destructive) */
  readonly status?: "empty" | "neutral" | "occupied" | "bill";
  /** secondary line (tab count/total) — omitted on empty tables */
  readonly sub?: string;
  /** percent position on the zone canvas */
  readonly x: number;
  readonly y: number;
}

const CHAIR = "absolute h-2.5 w-7 rounded-md bg-muted-foreground/30";

export function TableToken(props: TableTokenProps): JSX.Element {
  const width = () =>
    props.shape === "circle"
      ? "72px"
      : props.shape === "rect"
        ? "112px"
        : "64px";
  const height = () =>
    props.shape === "circle"
      ? "72px"
      : props.shape === "rect"
        ? "64px"
        : "112px";
  const status = () => props.status ?? "neutral";

  return (
    <button
      class="absolute flex touch-none select-none flex-col items-center justify-center border-2 text-center transition-transform duration-150 active:scale-95"
      classList={{
        "rounded-full": props.shape === "circle",
        "rounded-2xl": props.shape !== "circle",
        "border-dashed border-muted-foreground/40 bg-transparent text-muted-foreground":
          status() === "empty",
        "border-border bg-card text-foreground shadow-sm": status() !== "empty",
        "border-success": status() === "occupied",
        "border-destructive": status() === "bill",
        "scale-105 ring-2 ring-primary": props.selected === true,
      }}
      onClick={(e) => {
        e.stopPropagation();
        props.onClick?.();
      }}
      onPointerDown={(e) => props.onPointerDown?.(e)}
      style={{
        left: `${props.x}%`,
        top: `${props.y}%`,
        width: width(),
        height: height(),
      }}
      type="button"
    >
      {/* chair stubs */}
      <Show
        fallback={
          <>
            <span
              class={CHAIR}
              style={{ top: "-5px", left: "calc(50% - 14px)" }}
            />
            <span
              class={CHAIR}
              style={{ bottom: "-5px", left: "calc(50% - 14px)" }}
            />
          </>
        }
        when={props.shape !== "rect"}
      >
        <span class={`${CHAIR} top-1/2 -left-4 -mt-1.5 h-7 w-2.5`} />
        <span class={`${CHAIR} top-1/2 -right-4 -mt-1.5 h-7 w-2.5`} />
      </Show>

      <span class="relative font-bold text-body-sm leading-tight">
        {props.label}
      </span>
      <Show when={props.sub && status() !== "empty"}>
        <span
          class="relative font-semibold text-[10px]"
          classList={{
            "text-success": status() === "occupied",
            "text-destructive": status() === "bill",
          }}
        >
          {props.sub}
        </span>
      </Show>
    </button>
  );
}
