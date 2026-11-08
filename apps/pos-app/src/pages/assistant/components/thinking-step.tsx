import { TbOutlineBrain } from "solid-icons/tb";
import { type Component, createMemo, createSignal, Show } from "solid-js";
import { Markdown } from "~/components/ui/markdown";
import type { AiPart } from "~/lib/ai/chat-store";
import { createFollowScroll } from "~/lib/ai/create-follow-scroll";
import { CollapsibleStep } from "./collapsible-step";
import { TimelineStep } from "./timeline-step";

export type ThinkingPartData = Extract<AiPart, { type: "thinking" }>;

export interface ThinkingStepProps {
  isLast: boolean;
  part: ThinkingPartData;
}

/**
 * The thinking step, ported from sakti-code's ThinkingStep with Bahasa
 * labels: expanded while streaming as the last step, collapsed otherwise,
 * manual toggle overrides. `part` is a store proxy mutated IN PLACE —
 * reading part.isStreaming keeps the component reactive without the
 * parent recreating it, so userToggled survives streaming tokens.
 */
export const ThinkingStep: Component<ThinkingStepProps> = (props) => {
  const isActive = () => props.part.isStreaming;

  const label = createMemo(() => {
    if (isActive()) {
      return "Sedang berpikir…";
    }
    return "Berpikir";
  });

  // Ported from sakti-code: the thinking box pins to the newest reasoning
  // text while streaming, but only while the user is actually at the bottom
  // (scrolling up stops the pinning; re-approaching the bottom resumes it).
  // biome-ignore lint/suspicious/noUnassignedVariables: Assigned by SolidJS compiler transform
  let contentEl: HTMLDivElement | undefined;
  const follow = createFollowScroll({
    element: () => contentEl,
    trigger: () => [props.part.text, expanded()] as const,
    threshold: 24,
  });

  const [userToggled, setUserToggled] = createSignal<boolean | null>(null);
  const expanded = createMemo(() => {
    if (userToggled() !== null) {
      return userToggled() ?? false;
    }
    return isActive() && props.isLast;
  });

  return (
    <TimelineStep
      icon={
        <TbOutlineBrain
          class="h-4 w-4"
          classList={{ "animate-pulse": isActive() }}
        />
      }
      isLast={props.isLast}
    >
      <CollapsibleStep
        expanded={expanded()}
        label={
          <span classList={{ "animate-pulse": isActive() }}>{label()}</span>
        }
        onToggle={() => setUserToggled(!expanded())}
      >
        <div
          class="max-h-[200px] overflow-y-auto py-1 text-muted-foreground italic leading-relaxed"
          onScroll={follow.onScroll}
          ref={contentEl}
        >
          <Markdown
            class="text-sm [&_p]:m-0"
            isStreaming={isActive()}
            text={props.part.text}
          />
        </div>
      </CollapsibleStep>
      <Show when={isActive()}>
        <span class="sr-only">Sedang berpikir</span>
      </Show>
    </TimelineStep>
  );
};
