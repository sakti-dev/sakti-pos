import { createCodePlugin } from "@velomark/code";
import { Velomark } from "@velomark/core";
import { createMathPlugin } from "@velomark/math";
import type { Component } from "solid-js";
import { Show } from "solid-js";
import { cn } from "~/lib/utils";

const codePlugin = createCodePlugin();
const mathPlugin = createMathPlugin();

export interface MarkdownProps {
  class?: string;
  isStreaming?: boolean;
  text: string;
}

/**
 * Stream-safe markdown renderer (ported from sakti-code's desktop chat UI,
 * minus the mermaid plugin — POS answers don't carry diagrams). Styles come
 * from @velomark/core/styles.css imported in styles/index.css.
 */
export const Markdown: Component<MarkdownProps> = (props) => (
  <div
    class={cn("markdown-content max-w-none text-[0.95rem]", props.class)}
    data-component="markdown"
  >
    <Show when={props.text}>
      <Velomark
        animated={
          props.isStreaming
            ? {
                maxStaggerWindow: 800,
              }
            : false
        }
        caret={props.isStreaming ? "block" : undefined}
        markdown={props.text}
        plugins={{ code: codePlugin, math: mathPlugin }}
        remend={{}}
      />
    </Show>
  </div>
);
