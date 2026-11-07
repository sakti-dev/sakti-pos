import { signIn } from "@choochmeque/tauri-plugin-google-auth-api";
import { useNavigate } from "@solidjs/router";
import { createSignal } from "solid-js";
import { syncNow } from "~/lib/api/sync";
import {
  type CurrentCloudStaff,
  createRegister,
  exchangeGoogleIdToken,
  getCurrentCloudStaff,
  getMerchants,
  getOutlets,
  getRegisters,
  type Outlet,
  type Register,
  registerDevice,
  type SessionMerchant,
} from "~/lib/auth/cloud";
import { DeviceStorage } from "~/lib/auth/device";
import {
  getActiveStaff,
  loginWithCloudStaff,
  setOutletContext,
  setScope,
} from "~/lib/auth/session";
import { AuthStorage } from "~/lib/auth/storage";
import { createLogger, describeError } from "~/lib/utils";

const cloudAuthLogger = createLogger({
  domain: "AUTH",
  module: "cloud-auth-flow",
});

export type CloudAuthStep = "auth" | "merchant-picker" | "outlet-picker";

const routeForRole = (_role: string) => "/";

export function useCloudAuthFlow() {
  const navigate = useNavigate();
  const [step, setStep] = createSignal<CloudAuthStep>("auth");
  const [error, setError] = createSignal("");
  const [merchants, setMerchants] = createSignal<SessionMerchant[]>([]);
  const [outlets, setOutlets] = createSignal<Outlet[]>([]);
  const [picking, setPicking] = createSignal(false);

  const continueAfterAuth = async () => {
    const userMerchants = await getMerchants();
    cloudAuthLogger.info("continue_after_auth", {
      merchant_count: userMerchants.length,
    });
    if (userMerchants.length > 0) {
      setMerchants(userMerchants);
      setStep("merchant-picker");
      return;
    }

    navigate("/onboarding", { replace: true });
  };

  const handleSelectMerchant = async (merchant: SessionMerchant) => {
    setPicking(true);
    setError("");
    cloudAuthLogger.info("merchant_selected", {
      merchantId: merchant.merchantId,
    });
    try {
      const merchantOutlets = await getOutlets(merchant.merchantId);
      cloudAuthLogger.info("outlets_loaded", {
        count: merchantOutlets.length,
        merchantId: merchant.merchantId,
      });
      if (merchantOutlets.length > 0) {
        setOutlets(merchantOutlets);
        setStep("outlet-picker");
      } else {
        navigate(`/onboarding?merchantId=${merchant.merchantId}`, {
          replace: true,
        });
      }
    } catch (err) {
      cloudAuthLogger.error("outlets_load:failed", err, {
        merchantId: merchant.merchantId,
      });
      setError("Gagal memuat outlet");
    } finally {
      setPicking(false);
    }
  };

  const handleSelectOutlet = async (outlet: Outlet) => {
    setPicking(true);
    setError("");
    cloudAuthLogger.info("outlet_selected", {
      merchantId: outlet.merchantId,
      outletId: outlet.id,
      outletName: outlet.name,
    });
    try {
      cloudAuthLogger.info("registers_load:request", {
        outletId: outlet.id,
      });
      let outletRegisters = await getRegisters(outlet.id);
      cloudAuthLogger.info("registers_load:result", {
        count: outletRegisters.length,
        names: outletRegisters.map((register) => register.name).join(","),
        outletId: outlet.id,
      });

      // Registers are invisible plumbing: the outlet's device slot is
      // auto-selected (created on demand) — the owner never picks one.
      if (outletRegisters.length === 0) {
        outletRegisters = [await createRegister(outlet.id)];
        cloudAuthLogger.info("register_autocreated", { outletId: outlet.id });
      }
      const register =
        outletRegisters.find((candidate) => candidate.isActive) ??
        outletRegisters[0];

      await handleRegisterDevice(outlet, register);
    } catch (err) {
      cloudAuthLogger.error("registers_load:failed", err, {
        outletId: outlet.id,
      });
      setError("Gagal menyiapkan perangkat kasir");
      setPicking(false);
    }
  };

  /**
   * Tablet setup exchange: resolve the owner's staff row while the cloud
   * session is still present, swap the session for a device token scoped to
   * the chosen outlet + register, then continue offline-first with the
   * device token only.
   */
  const handleRegisterDevice = async (outlet: Outlet, register: Register) => {
    setPicking(true);
    setError("");

    let currentCloudStaff: CurrentCloudStaff;
    try {
      currentCloudStaff = await getCurrentCloudStaff(outlet.merchantId);
      cloudAuthLogger.info("current_cloud_staff:result", {
        claimed: currentCloudStaff.claimed,
        reason: currentCloudStaff.reason,
        staffId: currentCloudStaff.staff?.id,
        staffRole: currentCloudStaff.staff?.role,
      });
    } catch (err) {
      cloudAuthLogger.error("current_cloud_staff:failed", err, {
        merchantId: outlet.merchantId,
      });
      setError(`Gagal memeriksa staff cloud: ${describeError(err)}`);
      setPicking(false);
      return;
    }

    try {
      cloudAuthLogger.info("device_register:request", {
        outletId: outlet.id,
        registerId: register.id,
      });
      const result = await registerDevice(outlet.id, register.id);
      await DeviceStorage.saveToken(result.deviceToken);
      // The owner session never outlives setup: the tablet keeps only the
      // device token from here on.
      await AuthStorage.clearToken();
      cloudAuthLogger.info("device_register:completed", {
        registerId: register.id,
      });
    } catch (err) {
      cloudAuthLogger.error("device_register:failed", err, {
        outletId: outlet.id,
        registerId: register.id,
      });
      setError(`Gagal mendaftarkan perangkat: ${describeError(err)}`);
      setPicking(false);
      return;
    }

    try {
      setOutletContext(
        outlet.id,
        outlet.merchantId,
        register.id,
        outlet.timezone
      );
      // Merchant scope: every synced table is keyed by merchant_id, so an
      // outlet-scoped pull matches nothing (the pull_rows=0 bug).
      setScope(outlet.merchantId);
      await syncNow();
      cloudAuthLogger.info("sync:result", {
        merchantId: outlet.merchantId,
        scope: "merchant",
      });
    } catch (err) {
      cloudAuthLogger.error("sync:failed", err, {
        outletId: outlet.id,
      });
      setError(`Gagal menyinkronkan data: ${describeError(err)}`);
      setPicking(false);
      return;
    } finally {
      setPicking(false);
    }

    if (currentCloudStaff.staff) {
      try {
        // The cloud just vouched for this identity — the session starts from
        // cloud data even if the staff row has not landed locally yet.
        const authUser = await loginWithCloudStaff(currentCloudStaff.staff.id, {
          name: currentCloudStaff.staff.name,
          role: currentCloudStaff.staff.role,
        });
        navigate(routeForRole(authUser.role), { replace: true });
      } catch (err) {
        cloudAuthLogger.error("local_cloud_staff_login:failed", err, {
          staffId: currentCloudStaff.staff.id,
        });
        setError("Gagal memasukkan sesi. Coba lagi.");
      }
      return;
    }

    if (
      currentCloudStaff.reason === "ambiguous-owner" ||
      currentCloudStaff.reason === "not-allowed"
    ) {
      navigate("/auth/pin", { replace: true });
      return;
    }

    const activeStaff = await getActiveStaff();
    if (activeStaff.length === 0) {
      navigate(
        `/onboarding?merchantId=${outlet.merchantId}&outletId=${outlet.id}&registerId=${register.id}`,
        { replace: true }
      );
      return;
    }

    navigate("/auth/pin", { replace: true });
  };

  /**
   * Native Google sign-in: the google-auth plugin pops the on-device account
   * picker (Credential Manager) and returns an idToken; the API verifies it
   * and mints the cloud session. The browser/deep-link round trip is gone.
   */
  const handleGoogle = () => {
    (async () => {
      const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
      if (!clientId) {
        setError(
          "Google client ID belum dikonfigurasi (VITE_GOOGLE_CLIENT_ID)"
        );
        return;
      }
      try {
        cloudAuthLogger.info("google_signin:start");
        const tokens = await signIn({
          clientId,
          scopes: ["openid", "email", "profile"],
        });
        if (!tokens.idToken) {
          throw new Error("Google tidak mengembalikan ID token");
        }
        cloudAuthLogger.info("google_signin:id_token", {
          expiresAt: tokens.expiresAt,
        });
        const { sessionToken, user } = await exchangeGoogleIdToken(
          tokens.idToken
        );
        await AuthStorage.saveToken(sessionToken);
        cloudAuthLogger.info("google_exchange:success", { userId: user.id });
        await continueAfterAuth();
      } catch (err) {
        cloudAuthLogger.error("google_signin:failed", err);
        setError(`Login Google gagal: ${describeError(err)}`);
      }
    })();
  };

  return {
    continueAfterAuth,
    error,
    handleGoogle,
    handleSelectMerchant,
    handleSelectOutlet,
    merchants,
    outlets,
    picking,
    setError,
    setStep,
    step,
  };
}
