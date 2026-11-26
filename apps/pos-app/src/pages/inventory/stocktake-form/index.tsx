import { useSearchParams } from "@solidjs/router";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import { goBackTo } from "~/lib/nav/history-stack";
import { StocktakeCount } from "./components/stocktake-count";

export default function StocktakePage() {
  const [params] = useSearchParams();
  const scope = () =>
    params.scope === "ingredient" || params.scope === "retail"
      ? params.scope
      : "ingredient";

  const title = () =>
    scope() === "ingredient" ? "Opname Bahan Baku" : "Opname Barang Jadi";

  const backHref = () => `/inventory?tab=${scope()}`;

  return (
    <SubPageShell
      backHref={backHref()}
      backTo="/inventory"
      data-ssgoi-transition="/inventory/stocktake/new"
      title={title()}
    >
      <StocktakeCount
        onCancel={() => goBackTo("/inventory")}
        onDone={() => goBackTo("/inventory")}
        scope={scope()}
      />
    </SubPageShell>
  );
}
