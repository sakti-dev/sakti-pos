import { A } from "@solidjs/router";
import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { toast } from "solid-sonner";
import { UsersIcon } from "~/assets";
import { Numpad, PinDots, SuccessOverlay, UserCard } from "~/components/pin";
import { Button } from "~/components/ui/button";
import { getJoinedStaff } from "~/lib/auth/device";
import { getActiveStaff, getLastUserId } from "~/lib/auth/session";
import { provisionDeviceScope } from "~/lib/auth/startup";
import { cn } from "~/lib/utils";
import { buildRoster } from "../roster";
import { DIGIT_RE, MAX_PIN, type PinUser } from "../types";
import { usePinAuth } from "../use-pin-auth";
import { AccountSelector } from "./account-selector";

function pinTitleFor(mode: string): string {
  if (mode === "authorize") {
    return "Masukkan PIN pemilik atau supervisor";
  }
  if (mode === "new-pin") {
    return "Buat PIN baru kamu (6 angka)";
  }
  if (mode === "confirm-pin") {
    return "Konfirmasi PIN baru kamu";
  }
  return "Masukkan PIN untuk melanjutkan";
}

export function PinRightPanel() {
  const [staffList, setStaffList] = createSignal<PinUser[]>([]);
  const [currentUser, setCurrentUser] = createSignal<PinUser | null>(null);
  const [showUserList, setShowUserList] = createSignal(false);
  const [showSuccess, setShowSuccess] = createSignal(false);

  const auth = usePinAuth({
    user: currentUser,
    onSuccess: () => setShowSuccess(true),
  });

  onMount(async () => {
    const loadRoster = async (): Promise<ReturnType<typeof buildRoster>> =>
      buildRoster(await getActiveStaff());

    try {
      let users = await loadRoster();

      // Self-heal an interrupted join: the local DB has no staff rows but
      // this device holds a join context — the baseline pull never ran (or
      // failed mid-join). Provision once, then re-read: the staff row lands
      // and the gate works instead of dead-ending on "Staff not found".
      const joined = getJoinedStaff();
      if (users.length === 0 && joined) {
        await provisionDeviceScope();
        users = await loadRoster();
      }

      setStaffList(users);
      if (users.length > 0) {
        // Pre-selection priority: the last account that actually logged in
        // on this device (survives app restarts — sharing a tablet reopens
        // on whoever used it last), then a fresh join's invite staff, then
        // the roster's first row.
        const lastId = getLastUserId();
        const joinedNow = joined ?? getJoinedStaff();
        const mine =
          (lastId == null ? undefined : users.find((u) => u.id === lastId)) ??
          (joinedNow?.staffId == null
            ? undefined
            : users.find((u) => u.id === joinedNow.staffId));
        setCurrentUser(mine ?? users[0]);
      }
    } catch {
      // DB or provisioning not ready — the "Memuat data..." state holds and
      // the numpad stays hidden until an account exists.
    }
  });

  function selectUser(user: PinUser) {
    setCurrentUser(user);
    auth.reset();
    setShowUserList(false);
    toast.success(`Akun dipilih: ${user.name}`);
  }

  function handleKeydown(e: KeyboardEvent) {
    if (showUserList()) {
      if (e.key === "Escape") {
        setShowUserList(false);
      }
      return;
    }
    if (DIGIT_RE.test(e.key)) {
      auth.addDigit(e.key);
    } else if (e.key === "Backspace") {
      auth.removeDigit();
    } else if (e.key === "Enter" && auth.pin().length === MAX_PIN) {
      auth.submit();
    }
  }

  onMount(() => {
    window.addEventListener("keydown", handleKeydown);
    onCleanup(() => window.removeEventListener("keydown", handleKeydown));
  });

  return (
    <>
      {/* Right panel */}
      <div class="relative flex min-h-screen flex-1 flex-col items-center overflow-y-auto overflow-x-hidden bg-background p-6 pt-10 lg:justify-center lg:p-8">
        <div class="relative z-10 flex w-full max-w-[400px] flex-col items-center gap-5 py-6 sm:gap-6 lg:gap-2 lg:py-0">
          {/* Mobile logo + greeting — portrait only */}
          <div class="lg:hidden">
            <div class="flex flex-col items-center gap-3 lg:hidden">
              <img
                alt="Nata POS"
                class="h-12 w-12 rounded-sm object-contain"
                height={48}
                src="/logo.png"
                width={48}
              />
              <span class="font-bold font-display text-heading-sm text-primary dark:text-foreground">
                Nata POS
              </span>
            </div>

            {/* Greeting */}
            <div class="font-medium text-body-sm text-faint-foreground tracking-wide">
              Selamat datang kembali
            </div>
          </div>

          {/* No account yet (fresh join before the first sync, or an empty
              roster): nothing to type a PIN into — keep the numpad hidden
              so input can never reach the null-account guard. */}
          <Show
            fallback={
              <div class="text-center text-muted-foreground text-sm">
                Memuat data...
              </div>
            }
            when={currentUser()}
          >
            <UserCard user={currentUser()!} />
            {/* Belum aktif: an owner/supervisor must vouch before the account
                can set its first PIN. Replaces the PIN prompt entirely. */}
            <Show
              fallback={
                <>
                  {/* Title */}
                  <div class="text-center font-medium text-body text-muted-foreground leading-relaxed tracking-normal lg:text-caption lg:leading-normal">
                    {pinTitleFor(auth.mode())}
                  </div>

                  {/* PIN dots */}
                  <PinDots
                    hasError={!!auth.error()}
                    length={auth.pin().length}
                  />

                  {/* Error message */}
                  <div
                    class={cn(
                      "min-h-5 text-center font-medium text-body-sm text-danger transition duration-200 lg:min-h-4",
                      !auth.error() && "-translate-y-1 opacity-0",
                      !!auth.error() && "translate-y-0 opacity-100"
                    )}
                    role="alert"
                  >
                    {auth.error() || "PIN salah, coba lagi"}
                  </div>

                  {/* Numpad */}
                  <Numpad
                    disabled={auth.locked()}
                    onBackspace={auth.removeDigit}
                    onDigit={auth.addDigit}
                  />

                  {/* Switch account — hidden mid-flow */}
                  <Show when={auth.mode() === "login"}>
                    <div class="mt-1 flex flex-col items-center gap-2 lg:mt-0">
                      <Button
                        class="rounded-full px-5 py-2.5 text-faint-foreground hover:text-foreground"
                        look="outline"
                        onClick={() => setShowUserList(true)}
                        tone="neutral"
                      >
                        <UsersIcon class="h-[15px] w-[15px]" />
                        Ganti Akun
                      </Button>
                      {/* Same owner/supervisor gate as activation: vouch,
                        then the staff member sets a new PIN. */}
                      <button
                        class="text-caption text-faint-foreground underline underline-offset-4"
                        onClick={() => auth.startAuthorization()}
                        type="button"
                      >
                        Lupa PIN?
                      </button>
                      {/* Recovery hatch: local staff rows can be empty on a
                        fresh resync — the owner email login re-seeds them. */}
                      <A
                        class="text-caption text-faint-foreground underline underline-offset-4"
                        href="/auth/login"
                      >
                        Masuk dengan email pemilik
                      </A>
                    </div>
                  </Show>
                </>
              }
              when={currentUser()?.hasPin === false && auth.mode() === "login"}
            >
              <div class="flex w-full flex-col items-center gap-4 text-center">
                <p class="max-w-[32ch] font-medium text-body text-muted-foreground leading-relaxed">
                  Akun ini belum punya PIN. Pemilik atau supervisor perlu
                  mengaktifkannya terlebih dahulu.
                </p>
                <Button
                  disabled={auth.locked()}
                  onClick={() => auth.startAuthorization()}
                  size="lg"
                  type="button"
                >
                  Aktifkan Akun
                </Button>
                <Button
                  class="rounded-full px-5 py-2.5 text-faint-foreground hover:text-foreground"
                  look="outline"
                  onClick={() => setShowUserList(true)}
                  tone="neutral"
                >
                  <UsersIcon class="h-[15px] w-[15px]" />
                  Ganti Akun
                </Button>
              </div>
            </Show>
          </Show>
        </div>
      </div>

      {/* Account selector overlay — AnimatePresence for exit animation */}
      <AccountSelector
        onCancel={() => setShowUserList(false)}
        onSelect={selectUser}
        open={showUserList()}
        users={staffList()}
      />

      {/* Success overlay */}
      <SuccessOverlay show={showSuccess()} />
    </>
  );
}
