import type { JSX } from "solid-js";
import { goBackTo } from "~/lib/nav/history-stack";
import { SafeAreaShell } from "../safe-area-shell";
import { ScreenHeader } from "./screen-header";

interface SubPageShellProps {
  readonly backHref: string;
  readonly backLabel?: string;
  /**
   * Semantic back target: pop browser history to the nearest matching
   * entry (e.g. `"/catalog"` after a saved form) instead of walking one
   * step, which re-opens stale pages. Falls back to an in-place replace
   * when the target is not in the reachable stack.
   */
  readonly backTo?: string;
  readonly children: JSX.Element;
  /** When set, the back button walks browser history instead of backHref. */
  readonly onBack?: () => void;
  readonly right?: JSX.Element;
  readonly title: string;
  readonly [key: string]: unknown;
}

export const SubPageShell = (props: SubPageShellProps) => {
  const {
    backHref,
    backLabel,
    backTo,
    children,
    onBack,
    right,
    title,
    ...rest
  } = props;
  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    goBackTo(backTo!);
  };
  return (
    <SafeAreaShell {...rest} class="bg-muted">
      <ScreenHeader
        backHref={backHref}
        backLabel={backLabel}
        onBack={onBack ?? (backTo == null ? undefined : handleBack)}
        right={right}
        title={title}
      />
      {children}
    </SafeAreaShell>
  );
};
