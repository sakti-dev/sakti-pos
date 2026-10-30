import { useNavigate } from "@solidjs/router";
import { type Accessor, createSignal, onCleanup } from "solid-js";
import { toast } from "solid-sonner";
import { verifySupervisorPin } from "~/db/staff";
import { type AuthUser, login, setStaffPinLocal } from "~/lib/auth/session";
import { createLogger } from "~/lib/utils";
import { LOCK_DURATION_MS, MAX_ATTEMPTS, MAX_PIN, type PinUser } from "./types";

const routeForRole = (_role: string) => "/";

const pinLogger = createLogger({
  domain: "AUTH",
  module: "pin",
});

export type PinFlowMode = "login" | "authorize" | "new-pin" | "confirm-pin";

export interface UsePinAuthOptions {
  readonly onSuccess: (authUser: AuthUser) => void;
  /**
   * Null until the roster resolves — on a fresh join the staff row has not
   * synced yet. Every submit path guards on it: typing into a numpad with
   * no account must be a no-op, never a null dereference.
   */
  readonly user: Accessor<PinUser | null>;
}

/**
 * Shared tablet login state machine.
 *
 * - login: verify the staff PIN and start the session.
 * - authorize: an owner/supervisor PIN vouches for a PIN-less account
 *   (belum aktif) or a forgotten PIN before the account may set a new one.
 * - new-pin/confirm-pin: the staff member types their own new PIN, hashed
 *   on-device and synced via the outbox — the authorizer never sees it.
 */
export function usePinAuth(options: UsePinAuthOptions) {
  const navigate = useNavigate();

  const [pin, setPin] = createSignal("");
  const [error, setError] = createSignal("");
  const [attempts, setAttempts] = createSignal(0);
  const [locked, setLocked] = createSignal(false);
  const [verifying, setVerifying] = createSignal(false);
  const [mode, setMode] = createSignal<PinFlowMode>("login");
  const [firstEntry, setFirstEntry] = createSignal("");

  let lockTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(lockTimer));

  function registerFailure(message: string) {
    const nextAttempts = attempts() + 1;
    setAttempts(nextAttempts);
    if (nextAttempts >= MAX_ATTEMPTS) {
      setLocked(true);
      setError("Terlalu banyak percobaan. Coba lagi nanti.");
      toast.error("Akun terkunci sementara");
      lockTimer = setTimeout(reset, LOCK_DURATION_MS);
    } else {
      setError(`${message} (${MAX_ATTEMPTS - nextAttempts} percobaan tersisa)`);
      setTimeout(() => setPin(""), 500);
      setTimeout(() => setError(""), 3000);
    }
  }

  function reset() {
    setPin("");
    setError("");
    setAttempts(0);
    setLocked(false);
    setMode("login");
    setFirstEntry("");
  }

  /** An owner/supervisor must vouch before a PIN-less or locked-out account may set a new PIN. */
  function startAuthorization() {
    setMode("authorize");
    setPin("");
    setError("");
  }

  async function establishSession(staffId: string, pin: string) {
    const authUser = await login(staffId, pin);
    options.onSuccess(authUser);
    toast.success(`Selamat datang, ${authUser.name.split(" ")[0]}!`);
    setTimeout(
      () => navigate(routeForRole(authUser.role), { replace: true }),
      1200
    );
  }

  async function handlePinConfirmed() {
    const user = options.user();
    if (!user) {
      return;
    }
    if (mode() === "new-pin") {
      setFirstEntry(pin());
      setPin("");
      setMode("confirm-pin");
      setError("");
      return;
    }
    // confirm-pin
    if (pin() !== firstEntry()) {
      setPin("");
      setFirstEntry("");
      setMode("new-pin");
      setError("PIN tidak sama. Buat PIN baru dari awal.");
      return;
    }
    setVerifying(true);
    try {
      await setStaffPinLocal(user.id, pin());
      await establishSession(user.id, pin());
    } catch (err) {
      setError(describe(err));
      setPin("");
      setFirstEntry("");
      setMode("new-pin");
    } finally {
      setVerifying(false);
    }
  }

  async function submitAuthorize() {
    const staff = options.user();
    if (!staff) {
      return;
    }
    const approver = await verifySupervisorPin(pin());
    if (!approver) {
      pinLogger.warn("staff_authorization_failed", { staffId: staff.id });
      registerFailure("PIN pemilik/supervisor salah");
      return;
    }
    // Local verification against synced owner/supervisor rows — works
    // offline, same trust as the order-cancel approval. The approver only
    // vouches; the new PIN is typed by the staff member next.
    pinLogger.info("staff_authorization_granted", {
      approverRole: approver.role,
      staffId: staff.id,
    });
    setMode("new-pin");
    setPin("");
    setError("");
  }

  async function submitLogin() {
    const user = options.user();
    if (!user) {
      return;
    }
    // login() verifies the PIN AND establishes the session signal —
    // the router gate depends on it after navigation.
    await establishSession(user.id, pin());
  }

  async function submit() {
    if (locked() || pin().length !== MAX_PIN || verifying()) {
      return;
    }

    setVerifying(true);
    try {
      if (mode() === "authorize") {
        await submitAuthorize();
        return;
      }
      if (mode() === "login") {
        await submitLogin();
        return;
      }
      await handlePinConfirmed();
    } catch (err) {
      if (mode() === "login") {
        registerFailure(err instanceof Error ? err.message : "PIN salah");
      } else {
        setError(describe(err));
      }
      setPin("");
    } finally {
      setVerifying(false);
    }
  }

  function addDigit(d: string) {
    if (locked() || verifying() || pin().length >= MAX_PIN) {
      return;
    }
    const next = pin() + d;
    setPin(next);
    if (next.length === MAX_PIN) {
      setTimeout(submit, 200);
    }
  }

  function removeDigit() {
    if (locked() || verifying() || pin().length === 0) {
      return;
    }
    setPin(pin().slice(0, -1));
  }

  return {
    pin,
    error,
    locked,
    addDigit,
    removeDigit,
    submit,
    reset,
    startAuthorization,
    verifying,
    mode,
  };
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : "Terjadi kesalahan";
}
