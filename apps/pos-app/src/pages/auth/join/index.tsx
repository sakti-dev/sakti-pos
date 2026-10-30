import { useNavigate } from "@solidjs/router";
import { createSignal, onMount, Show } from "solid-js";
import { toast } from "solid-sonner";
import { Button } from "~/components/ui/button";
import {
  TextField,
  TextFieldInput,
  TextFieldLabel,
} from "~/components/ui/text-field";
import { joinDevice, updateOwnDevicePin } from "~/lib/auth/cloud";
import {
  clearJoinedStaff,
  DeviceStorage,
  getJoinedStaff,
  setJoinedStaff,
} from "~/lib/auth/device";
import { login } from "~/lib/auth/session";
import { provisionDeviceScope } from "~/lib/auth/startup";
import { createLogger, describeError } from "~/lib/utils";

const joinLogger = createLogger({
  domain: "AUTH",
  module: "device-join",
});

const CODE_PATTERN = /^[A-Z0-9]{8}$/;
const PIN_PATTERN = /^\d{6}$/;

const routeForRole = (_role: string) => "/";

type JoinStep = "code" | "set-pin" | "profile";

export default function JoinPage() {
  const navigate = useNavigate();
  const [step, setStep] = createSignal<JoinStep>("code");
  const [code, setCode] = createSignal("");
  const [error, setError] = createSignal("");
  const [ownPinError, setOwnPinError] = createSignal("");
  const [joining, setJoining] = createSignal(false);
  const [joinedStaff, setJoined] = createSignal(getJoinedStaff());
  const [pin, setPin] = createSignal("");
  const [pinConfirm, setPinConfirm] = createSignal("");
  const [savingPin, setSavingPin] = createSignal(false);

  onMount(() => {
    // A device that already joined boots into its profile — unless the
    // initial PIN setup never finished (e.g. a failed call), then reopen
    // the PIN step instead of stranding the karyawan.
    const joined = getJoinedStaff();
    if (joined) {
      setStep(joined.needsPin ? "set-pin" : "profile");
      return;
    }
    DeviceStorage.getToken().then((token) => {
      if (token && !getJoinedStaff()) {
        joinLogger.warn("device_token_without_staff_context", {});
      }
    });
  });

  async function handleJoin(event: SubmitEvent) {
    event.preventDefault();
    const normalized = code().trim().toUpperCase();
    if (!CODE_PATTERN.test(normalized)) {
      setError("Kode harus 8 huruf/kapital tanpa spasi");
      return;
    }

    setJoining(true);
    setError("");
    try {
      joinLogger.info("device_join:request", {});
      const result = await joinDevice(normalized);
      await DeviceStorage.saveToken(result.deviceToken);
      setJoinedStaff({
        staffId: result.staffId,
        staffName: result.staffName,
        staffRole: result.staffRole,
        merchantId: result.merchantId,
        merchantName: result.merchantName,
        needsPin: !result.hasPin,
      });
      setJoined(getJoinedStaff());
      setCode("");
      joinLogger.info("device_join:completed", {
        staffId: result.staffId,
        merchantId: result.merchantId,
      });

      // No PIN yet (belum aktif)? Let the karyawan create their own right
      // here — the single-use invite code already vouched for them. With a
      // PIN already set (owner reset earlier), provision the device
      // pipeline first — the PIN gate verifies against the LOCAL synced
      // row, so the baseline pull must land it before the gate renders —
      // then go to the PIN gate.
      if (result.hasPin) {
        joinLogger.info("device_join:existing_pin_gate", {
          staffId: result.staffId,
        });
        await provisionDeviceScope();
        navigate("/auth/pin", { replace: true });
      } else {
        setStep("set-pin");
      }
    } catch (err) {
      joinLogger.error("device_join:failed", err, {});
      setError(describeError(err));
    } finally {
      setJoining(false);
    }
  }

  async function handleSavePin() {
    if (!PIN_PATTERN.test(pin())) {
      setOwnPinError("PIN harus 6 angka");
      return;
    }
    if (pin() !== pinConfirm()) {
      setOwnPinError("PIN tidak sama. Coba lagi.");
      setPin("");
      setPinConfirm("");
      return;
    }
    setSavingPin(true);
    setOwnPinError("");
    try {
      const staff = joinedStaff();
      if (!staff) {
        throw new Error("Staff context missing");
      }
      // Cloud first: the server is the source of truth for the PIN.
      await updateOwnDevicePin(pin());
      // Persist that the PIN step is done, so a restart boots to the PIN gate.
      setJoinedStaff({ ...staff, needsPin: false });
      setJoined(getJoinedStaff());
      joinLogger.info("own_pin_set_at_join", { staffId: staff.staffId });
      toast.success("PIN kamu tersimpan");

      // Then provision: scope + sync client + outlet context + baseline
      // pull — the staff row (PIN hash included) lands in the local DB.
      await provisionDeviceScope();

      // Local login against the synced row: verification is real, against
      // the same hash every later login will check.
      await login(staff.staffId, pin());
      joinLogger.info("join_login_completed", { staffId: staff.staffId });
      toast.success(`Selamat datang, ${staff.staffName.split(" ")[0]}!`);
      navigate(routeForRole(staff.staffRole), { replace: true });
    } catch (err) {
      joinLogger.error("own_pin_set:failed", err, {});
      setOwnPinError(
        err instanceof Error && err.message.includes("No joined-staff")
          ? "Sesi pendaftaran hilang — masukkan kode undangan lagi."
          : describeError(err)
      );
    } finally {
      setSavingPin(false);
    }
  }

  async function handleSignOut() {
    await DeviceStorage.clearToken();
    clearJoinedStaff();
    setJoined(null);
    setStep("code");
    joinLogger.info("device_join:signed_out", {});
    navigate("/auth/login", { replace: true });
  }

  return (
    <div class="flex h-full flex-col items-center justify-center gap-6 bg-background px-6">
      {/* Step: enter invite code */}
      <Show
        fallback={
          <Show
            fallback={
              <div class="flex w-full max-w-sm flex-col items-center gap-2 text-center">
                <div class="grid size-16 place-items-center rounded-full bg-primary/10 font-semibold text-2xl text-primary">
                  {joinedStaff()?.staffName.charAt(0).toUpperCase()}
                </div>
                <h1 class="font-semibold text-xl">
                  {joinedStaff()?.staffName}
                </h1>
                <p class="text-muted-foreground text-sm">
                  {joinedStaff()?.staffRole === "manager"
                    ? "Supervisor"
                    : "Kasir"}{" "}
                  · {joinedStaff()?.merchantName}
                </p>
                <p class="mt-4 text-muted-foreground text-xs">
                  Perangkat ini terhubung dengan akun karyawan Anda. Fitur
                  kehadiran (absensi) akan tersedia di pembaruan berikutnya.
                </p>
                <Button
                  class="mt-6 w-full"
                  look="outline"
                  onClick={handleSignOut}
                  tone="neutral"
                >
                  Keluar dari perangkat ini
                </Button>
              </div>
            }
            when={step() === "set-pin"}
          >
            <form
              class="flex w-full max-w-sm flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                handleSavePin();
              }}
            >
              <div>
                <h1 class="font-semibold text-xl">
                  Halo, {joinedStaff()?.staffName.split(" ")[0]}!
                </h1>
                <p class="mt-1 text-muted-foreground text-sm">
                  Amankan akunmu: buat PIN baru kamu. PIN dipakai untuk masuk di
                  perangkat kasir toko.
                </p>
              </div>

              <Show when={ownPinError()}>
                <div class="rounded-lg bg-destructive/10 px-3 py-2 text-destructive text-sm">
                  {ownPinError()}
                </div>
              </Show>

              <TextField
                class="w-full"
                onChange={(v) => {
                  setPin(v.replace(/\D/g, ""));
                  setOwnPinError("");
                }}
                value={pin()}
              >
                <TextFieldLabel for="join-pin">PIN baru</TextFieldLabel>
                <TextFieldInput
                  id="join-pin"
                  inputmode="numeric"
                  maxlength={6}
                  type="password"
                />
              </TextField>

              <TextField
                class="w-full"
                onChange={(v) => {
                  setPinConfirm(v.replace(/\D/g, ""));
                  setOwnPinError("");
                }}
                value={pinConfirm()}
              >
                <TextFieldLabel for="join-pin-confirm">
                  Konfirmasi PIN baru
                </TextFieldLabel>
                <TextFieldInput
                  id="join-pin-confirm"
                  inputmode="numeric"
                  maxlength={6}
                  type="password"
                />
              </TextField>

              <Button
                disabled={
                  savingPin() || pin().length !== 6 || pinConfirm().length !== 6
                }
                size="xl"
                type="submit"
              >
                {savingPin() ? "Menyimpan…" : "Simpan PIN"}
              </Button>
            </form>
          </Show>
        }
        when={step() === "code" && !joinedStaff()}
      >
        <form class="flex w-full max-w-sm flex-col gap-4" onSubmit={handleJoin}>
          <div>
            <h1 class="font-semibold text-xl">Gabung sebagai Karyawan</h1>
            <p class="mt-1 text-muted-foreground text-sm">
              Masukkan kode undangan dari pemilik toko untuk menghubungkan
              perangkat ini dengan akun karyawan Anda.
            </p>
          </div>

          <Show when={error()}>
            <div class="rounded-lg bg-destructive/10 px-3 py-2 text-destructive text-sm">
              {error()}
            </div>
          </Show>

          <TextField
            class="w-full"
            onChange={(v) => {
              setCode(v.toUpperCase());
              setError("");
            }}
            value={code()}
          >
            <TextFieldLabel for="invite-code">Kode Undangan</TextFieldLabel>
            <TextFieldInput
              autocapitalize="characters"
              autocomplete="off"
              class="text-center font-mono text-lg tracking-[0.3em]"
              id="invite-code"
              inputmode="text"
              maxlength={8}
              placeholder="AB12CD34"
            />
          </TextField>

          <Button
            disabled={joining() || code().length !== 8}
            size="xl"
            type="submit"
          >
            {joining() ? "Menghubungkan…" : "Hubungkan Perangkat"}
          </Button>
        </form>
      </Show>
    </div>
  );
}
