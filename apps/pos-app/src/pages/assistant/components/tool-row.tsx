import { TbOutlineDatabase } from "solid-icons/tb";
import { type Component, createSignal, Show } from "solid-js";
import type { AiPart } from "~/lib/ai/chat-store";
import { CollapsibleStep } from "./collapsible-step";
import { TimelineStep } from "./timeline-step";

export type ToolPartData = Extract<AiPart, { type: "tool" }>;

export interface ToolRowProps {
  isLast: boolean;
  part: ToolPartData;
}

/**
 * The collapsed data-fetch row ("using tool_name to get the data" — the
 * coding-agent look), ported from sakti-code's tool summary row and
 * adapted to the assistant's request_data tools with Bahasa labels.
 * Tapping it expands the raw detail (tool name + row count). `part` is a
 * store proxy mutated IN PLACE — completion flips status reactively
 * without recreating the row, so its expanded state survives streaming.
 */
export const ToolRow: Component<ToolRowProps> = (props) => {
  const [expanded, setExpanded] = createSignal(false);

  const label = () => {
    if (props.part.status === "running") {
      return "Mengambil data toko…";
    }
    return "Mengambil data toko";
  };

  const muted = () => {
    if (props.part.status === "done" && props.part.rows !== undefined) {
      return `${props.part.rows} baris`;
    }
    return;
  };

  return (
    <TimelineStep
      icon={
        <TbOutlineDatabase
          class="h-4 w-4"
          classList={{ "animate-pulse": props.part.status === "running" }}
        />
      }
      isLast={props.isLast}
    >
      <CollapsibleStep
        expanded={expanded()}
        label={
          <span>
            {label()}
            <Show when={muted()}>
              <span class="ml-1 text-muted-foreground text-xs">{muted()}</span>
            </Show>
          </span>
        }
        onToggle={() => setExpanded(!expanded())}
      >
        <div class="py-1 text-muted-foreground text-xs">
          <div>tool: {props.part.tool}</div>
          <div>status: {props.part.status}</div>
        </div>
      </CollapsibleStep>
    </TimelineStep>
  );
};
