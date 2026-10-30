import { useLocation, useNavigate } from "@solidjs/router";
import { listen } from "@tauri-apps/api/event";
import { getCurrent } from "@tauri-apps/plugin-deep-link";
import {
  createEffect,
  onCleanup,
  onMount,
  type ParentComponent,
  Show,
  untrack,
} from "solid-js";
import { toast } from "solid-sonner";
import { PreparingOverlay } from "~/components/preparing-overlay";
import { exchangeGoogleOAuthCode, getMerchants } from "~/lib/auth/cloud";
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
import { createLogger, describeError } from "~/lib/utils";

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

async function handleOAuthUrl(
  url: string,
  navigate: ReturnType<typeof useNavigate>
) {
  try {
    const parsed = new URL(
      url.replace("sakti-pos-dev://", "http://localhost/")
    );
    const code = parsed.searchParams.get("code");
    if (!code) {
      logger.warn("no_code_in_url", { url });
      return;
    }

    logger.info("exchange_start", { code });
    const { sessionToken, user } = await exchangeGoogleOAuthCode(code);
    await AuthStorage.saveToken(sessionToken);
    logger.info("exchange_success", { userId: user.id });

    const merchants = await getMerchants();
    if (merchants.length > 0) {
      navigate("/auth/login", { replace: true });
      toast.success(`Selamat datang, ${user.name.split(" ")[0]}!`);
    } else {
      navigate("/onboarding", { replace: true });
      toast.success("Akun terdaftar! Lengkapi profil bisnis Anda.");
    }
  } catch (err) {
    logger.error("exchange_failed", err, { url });
    toast.error(describeError(err));
  }
}

export const AuthProvider: ParentComponent = (props) => {
  const navigate = useNavigate();
  const location = useLocation();

  onMount(async () => {
    // Check for cold-start URLs (arrived before JS listener was ready)
    try {
      const currentUrls = await getCurrent();
      if (currentUrls) {
        for (const url of currentUrls) {
          if (url.includes("sakti-pos-dev://auth")) {
            logger.info("cold_start_url", { url });
            handleOAuthUrl(url, navigate);
          }
        }
      }
    } catch {
      // Deep-link plugin may not be available in dev browser
    }

    const unlisten = await listen<string>("google-oauth-callback", (event) => {
      logger.info("event_received", { url: event.payload });
      handleOAuthUrl(event.payload, navigate);
    });

    onCleanup(() => unlisten());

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
