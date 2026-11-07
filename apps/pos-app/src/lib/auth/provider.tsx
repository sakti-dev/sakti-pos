import { useLocation, useNavigate } from "@solidjs/router";
import {
  createEffect,
  onMount,
  type ParentComponent,
  Show,
  untrack,
} from "solid-js";
import { PreparingOverlay } from "~/components/preparing-overlay";
import { DeviceStorage, getJoinedStaff } from "~/lib/auth/device";
import { markCloudToken, markDeviceToken, paired } from "~/lib/auth/pairing";
import { canAccessRoute } from "~/lib/auth/roles";
import {
  currentOutletId,
  currentUser,
  currentUserRole,
} from "~/lib/auth/session";
import {
  ensureStartup,
  hasCompletedStartup,
  isStartupReady,
} from "~/lib/auth/startup";
import { AuthStorage } from "~/lib/auth/storage";
import { createLogger } from "~/lib/utils";

const logger = createLogger({
  domain: "AUTH",
  module: "auth-provider",
});

const PUBLIC_PATHS = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/pin",
  "/onboarding",
  "/experiment",
]);

export const AuthProvider: ParentComponent = (props) => {
  const navigate = useNavigate();
  const location = useLocation();

  onMount(async () => {
    // Pairing check: a cloud session OR a device token makes this a paired
    // device. AuthStorage/DeviceStorage writes keep `paired` current after
    // this point.
    const [cloudToken, deviceToken] = await Promise.all([
      AuthStorage.getToken(),
      DeviceStorage.getToken(),
    ]);
    markCloudToken(cloudToken != null);
    markDeviceToken(deviceToken != null);
  });

  // Session gate, reactive to both pairing state and navigation:
  //   unpaired                       → email login (first pairing / token gone)
  //   joined, PIN setup unfinished   → finish the join flow (PIN form)
  //   paired, no session             → staff select + PIN (every app start/reload)
  //   paired, session ✓              → through
  // A joined phone is a kasir like any tablet: once its PIN setup is done
  // it follows the same PIN gate into the app.
  createEffect(() => {
    // Track the reactive inputs the gate depends on.
    const path = location.pathname;
    const isPaired = paired();
    const hasSession = currentUser() != null;

    const isPublic = PUBLIC_PATHS.has(path) || path.startsWith("/auth/");
    if (isPublic || isPaired === undefined) {
      return;
    }

    // The device joined but its initial PIN call never succeeded: reopen
    // the join flow's PIN step instead of stranding the karyawan.
    if (getJoinedStaff()?.needsPin && !hasSession) {
      if (path !== "/auth/join") {
        logger.info("redirect_joined_device", { path, reason: "needs_pin" });
        navigate("/auth/join", { replace: true });
      }
      return;
    }

    if (!isPaired) {
      logger.info("redirect_unpaired", { path });
      navigate("/auth/login", { replace: true });
      return;
    }

    if (!hasSession) {
      logger.info("redirect_pin_gate", { path });
      navigate("/auth/pin", { replace: true });
      return;
    }

    // Role gate: kasir stays on the sales floor; supervisor/owner reach
    // dashboard, catalog, inventory, and settings (staff management stays
    // owner-only, enforced again inside the team page).
    const role = currentUserRole();
    if (role && !canAccessRoute(role, path)) {
      logger.info("redirect_role_denied", { path, role });
      navigate("/transactions/cash-register", { replace: true });
      return;
    }
  });

  // Startup handshake runs exactly once per login — only a session flip may
  // re-trigger it. untrack() keeps ensureStartup's internal signal reads
  // (outlet context) out of the dependency set: baresync's poll cycle can
  // otherwise re-run this effect through unrelated signal writes, firing a
  // full handshake + sync round-trip every poll while the user sits idle.
  createEffect(() => {
    const hasSession = currentUser() != null;
    if (hasSession) {
      untrack(() => ensureStartup());
    }
  });

  // Rendering gate: hold on the preparing screen from the very first render
  // when this outlet's blocking handshake hasn't completed yet (reactive via
  // isStartupReady), so the dashboard never flashes before the overlay.
  const outletReady = () => {
    const hasSession = currentUser() != null;
    const outletId = currentOutletId();
    if (!(hasSession && outletId)) {
      return true;
    }
    return hasCompletedStartup(outletId);
  };

  return (
    <Show
      fallback={<PreparingOverlay show={true} />}
      when={
        (isStartupReady() && outletReady()) ||
        PUBLIC_PATHS.has(location.pathname) ||
        location.pathname.startsWith("/auth/")
      }
    >
      {props.children}
    </Show>
  );
};
