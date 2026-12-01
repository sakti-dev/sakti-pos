/* @refresh reload */
import { QueryClientProvider } from "@tanstack/solid-query";
import { render } from "solid-js/web";
import { UpdateGateOverlay } from "./components/update-gate-overlay";
import { DrizzleOrderRepository } from "./db/orders";
import { hydrateChargeConfigFromDb } from "./db/outlets";
import {
  queryClient,
  SyncClientProvider,
} from "./lib/api/sync-client-provider.tsx";
import { loadOutletContext } from "./lib/auth/session";
import { startGateMonitor } from "./lib/fleet";
import { installHistoryStack } from "./lib/nav/history-stack";
import { startPaymentEventCapture } from "./lib/qris/detection";
import { setOrderRepository } from "./lib/sales/order-repository";
import "./styles/index.css";
import AppRoutes from "./routes.tsx";

loadOutletContext();
installHistoryStack();
hydrateChargeConfigFromDb().catch(() => {
  // Hydration is best-effort; the cached config stays in force.
});
setOrderRepository(new DrizzleOrderRepository());
startPaymentEventCapture();
startGateMonitor();

const root = document.getElementById("root");

render(
  () => (
    <QueryClientProvider client={queryClient}>
      <SyncClientProvider>
        <AppRoutes />
        <UpdateGateOverlay />
      </SyncClientProvider>
    </QueryClientProvider>
  ),
  root!
);
