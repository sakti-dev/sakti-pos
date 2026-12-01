import { useNavigate } from "@solidjs/router";
import type { JSX } from "solid-js";
import { FloorPlanBoard } from "~/components/dining/floor-plan-board";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";

/** Board in select mode: read-only, tap a table = return the choice to
    the hold form (multi-tab tables are pickable — friends sit together,
    pay apart). */
export function HoldTablePickPage(): JSX.Element {
  const navigate = useNavigate();
  return (
    <SubPageShell
      backHref="/transactions/cash-register/hold"
      title="Pilih meja"
    >
      <div class="flex h-full min-h-0 flex-1 flex-col pt-3">
        <FloorPlanBoard
          mode="select"
          onPick={(tableId) => {
            navigate(`/transactions/cash-register/hold?table=${tableId}`, {
              replace: true,
            });
          }}
        />
      </div>
    </SubPageShell>
  );
}

export default HoldTablePickPage;
