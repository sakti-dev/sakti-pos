import { useParams } from "@solidjs/router";
import { FiShare2, FiUserX } from "solid-icons/fi";
import { createResource, createSignal, For, Show } from "solid-js";
import { toast } from "solid-sonner";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import { OwnerPinDialog } from "~/components/owner-pin-dialog";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  TextField,
  TextFieldInput,
  TextFieldLabel,
} from "~/components/ui/text-field";
import { getStaff } from "~/db/staff";
import { setElevatedToken } from "~/lib/api/eden";
import {
  deactivateTeamMember,
  inviteTeamMember,
  isCloudAuthenticated,
  resetTeamMemberPin,
  updateTeamMember,
} from "~/lib/auth/cloud";
import type { StaffRole } from "~/lib/auth/pin";
import { ROLE_LABELS } from "~/lib/auth/roles";
import {
  currentMerchantId,
  currentUser,
  currentUserRole,
  setStaffPinLocal,
} from "~/lib/auth/session";
import { goBackTo } from "~/lib/nav/history-stack";
import { shareHandover } from "~/lib/share";
import { createLogger, describeError } from "~/lib/utils";

const detailLogger = createLogger({
  domain: "TEAM",
  module: "member-detail",
});

const PIN_PATTERN = /^\d{6}$/;

const ROLE_OPTIONS: Array<{
  role: StaffRole;
  label: string;
  caption: string;
}> = [
  {
    role: "cashier",
    label: "Kasir",
    caption: "Jualan & shift — tidak bisa lihat laporan",
  },
  {
    role: "manager",
    label: "Supervisor",
    caption: "+ Batalkan pesanan, tutup shift, lihat laporan",
  },
];

function roleLabel(role: string): string {
  return ROLE_LABELS[role as StaffRole] ?? role;
}

function initialsOf(name: string): string {
  return name
    .split(" ")
    .map((part) => part.charAt(0).toUpperCase())
    .slice(0, 2)
    .join("");
}

export default function MemberDetailPage() {
  const params = useParams();
  const merchantId = currentMerchantId();
  const viewerRole = currentUserRole();

  const [member, { refetch }] = createResource(
    () => params.id ?? "",
    async (id) => {
      const rows = await getStaff();
      return rows.find((row) => row.id === id);
    }
  );

  const hasOutstandingInvite = () => {
    const expires = member()?.staffInviteExpiresAt;
    return !!expires && new Date(expires).getTime() > Date.now();
  };

  // Elevation: viewing is free; writes require the owner's cloud identity
  // (cloud session, or PIN-elevated session via the device token).
  const [elevated, setElevated] = createSignal<boolean | null>(null);
  const [pinOpen, setPinOpen] = createSignal(false);
  const [pendingAction, setPendingAction] = createSignal<
    (() => Promise<void>) | null
  >(null);

  const ensureElevated = async (): Promise<boolean> => {
    if (elevated() !== null) {
      return elevated() === true;
    }
    const authenticated = await isCloudAuthenticated();
    setElevated(authenticated);
    return authenticated;
  };

  const withElevation = (action: () => Promise<void>): Promise<void> =>
    ensureElevated().then((ok) => {
      if (ok) {
        return action();
      }
      setPendingAction(() => action);
      setPinOpen(true);
    });

  const handleElevated = (token: string) => {
    setElevatedToken(token);
    setElevated(true);
    detailLogger.info("elevation_granted", {});
    const action = pendingAction();
    setPendingAction(null);
    action?.().catch((err) => {
      detailLogger.error("pending_action_failed", err, {});
      toast.error(describeError(err));
    });
  };

  // Profile edit
  const [name, setName] = createSignal("");
  const [hydrated, setHydrated] = createSignal(false);
  const [savingProfile, setSavingProfile] = createSignal(false);
  const [profileError, setProfileError] = createSignal("");

  createResource(
    () => member(),
    (row) => {
      if (row && !hydrated()) {
        setName(row.name);
        setHydrated(true);
      }
    }
  );

  const profileDirty = () => {
    const row = member();
    if (!row) {
      return false;
    }
    return name().trim() !== row.name;
  };

  async function saveProfile() {
    setProfileError("");
    setSavingProfile(true);
    try {
      await withElevation(async () => {
        await updateTeamMember(params.id ?? "", {
          name: name().trim(),
        });
        detailLogger.info("profile_updated", { staffId: params.id ?? "" });
        toast.success("Perubahan tersimpan");
        await refetch();
      });
    } catch (err) {
      detailLogger.error("profile_update_failed", err, {
        staffId: params.id ?? "",
      });
      setProfileError(describeError(err));
    } finally {
      setSavingProfile(false);
    }
  }

  // Invite
  const [inviteOpen, setInviteOpen] = createSignal(false);
  const [inviteCode, setInviteCode] = createSignal("");

  const handleInvite = () => {
    withElevation(async () => {
      const result = await inviteTeamMember(params.id ?? "");
      setInviteCode(result.code);
      setInviteOpen(true);
      detailLogger.info("invite_generated", { staffId: params.id ?? "" });
      await refetch();
    });
  };

  // Own PIN: local change (offline, outbox). Other members: owner reset.
  const [ownPinError, setOwnPinError] = createSignal("");

  async function handleOwnPin() {
    if (!PIN_PATTERN.test(resetPin())) {
      setOwnPinError("PIN harus 6 angka");
      return;
    }
    if (resetPin() !== pinConfirm()) {
      setOwnPinError("PIN tidak sama");
      setPinConfirm("");
      return;
    }
    setResetting(true);
    try {
      await setStaffPinLocal(params.id ?? "", resetPin());
      toast.success("PIN kamu diperbarui");
      detailLogger.info("own_pin_changed", { staffId: params.id });
      setResetPin("");
      setPinConfirm("");
    } catch (err) {
      detailLogger.error("own_pin_change_failed", err, { staffId: params.id });
      toast.error(describeError(err));
    } finally {
      setResetting(false);
    }
  }

  // Reset PIN
  const [resetPin, setResetPin] = createSignal("");
  const [pinConfirm, setPinConfirm] = createSignal("");
  const isSelf = currentUser()?.id === (params.id ?? "");
  const [resetting, setResetting] = createSignal(false);

  async function handleResetPin() {
    if (resetPin().length !== 6) {
      toast.error("PIN sementara harus 6 angka");
      return;
    }
    setResetting(true);
    try {
      await withElevation(async () => {
        await resetTeamMemberPin(params.id ?? "", resetPin());
        setKnownPin(resetPin());
        toast.success(`PIN ${member()?.name ?? "karyawan"} direset`);
        detailLogger.info("pin_reset", { staffId: params.id ?? "" });
        setResetPin("");
        await refetch();
      });
    } catch (err) {
      detailLogger.error("pin_reset_failed", err, { staffId: params.id ?? "" });
      toast.error(describeError(err));
    } finally {
      setResetting(false);
    }
  }

  // Share helpers — same hand-over message as the add-member flow. The PIN
  // is only included when the owner just set it here (hashed PINs are not
  // retrievable later).
  const [knownPin, setKnownPin] = createSignal("");

  function shareInviteText(): string {
    const row = member();
    return [
      `Kamu ditambahkan sebagai ${roleLabel(row?.role ?? "cashier")} di Sakti POS!`,
      "",
      `Nama: ${row?.name ?? ""}`,
      ...(knownPin()
        ? [`PIN sementara: ${knownPin()} (wajib diganti saat login pertama)`]
        : []),
      "",
      `Kode undangan perangkat: ${inviteCode()}`,
      "Buka aplikasi Sakti POS → Gabung sebagai Karyawan, lalu masukkan kode ini di perangkatmu.",
    ].join("\n");
  }

  async function handleShareInvite(): Promise<void> {
    await shareHandover(shareInviteText());
  }

  // Role change (with confirm)
  const [roleConfirmOpen, setRoleConfirmOpen] = createSignal(false);
  const [pendingRole, setPendingRole] = createSignal<StaffRole | null>(null);
  const [changingRole, setChangingRole] = createSignal(false);

  function requestRoleChange(next: StaffRole) {
    if (member() && member()!.role !== next) {
      setPendingRole(next);
      setRoleConfirmOpen(true);
    }
  }

  async function handleRoleConfirm() {
    const next = pendingRole();
    if (!next) {
      return;
    }
    setChangingRole(true);
    try {
      await withElevation(async () => {
        await updateTeamMember(params.id ?? "", {
          role: next as "cashier" | "manager",
        });
        toast.success(
          `${member()?.name ?? "Anggota"} sekarang ${ROLE_LABELS[next]}`
        );
        detailLogger.info("role_changed", {
          role: next,
          staffId: params.id ?? "",
        });
        setRoleConfirmOpen(false);
        await refetch();
      });
    } catch (err) {
      detailLogger.error("role_change_failed", err, {
        staffId: params.id ?? "",
      });
      toast.error(describeError(err));
    } finally {
      setChangingRole(false);
    }
  }

  // Deactivate
  const [deactivateOpen, setDeactivateOpen] = createSignal(false);
  const [deactivating, setDeactivating] = createSignal(false);

  async function handleDeactivate() {
    setDeactivating(true);
    try {
      await withElevation(async () => {
        await deactivateTeamMember(params.id ?? "");
        toast.success(`${member()?.name ?? "Anggota"} dinonaktifkan`);
        detailLogger.info("member_deactivated", { staffId: params.id ?? "" });
        setDeactivateOpen(false);
        goBackTo("/setting/teams");
      });
    } catch (err) {
      detailLogger.error("deactivate_failed", err, {
        staffId: params.id ?? "",
      });
      toast.error(describeError(err));
    } finally {
      setDeactivating(false);
    }
  }

  return (
    <SubPageShell
      backHref="/setting/teams"
      backTo="/setting/teams"
      data-ssgoi-transition="/setting/teams"
      title={member()?.name ?? "Detail Anggota"}
    >
      <div class="scrollbar-none flex-1 overflow-y-auto px-5 py-6 pb-28">
        <Show
          fallback={
            <p class="text-body-sm text-muted-foreground">Memuat data…</p>
          }
          when={member()}
        >
          {(m) => (
            <div class="mx-auto flex w-full max-w-2xl flex-col gap-5">
              {/* Identity header */}
              <div class="flex items-center gap-3.5">
                <div class="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-accent-soft font-bold font-display text-body text-primary">
                  {initialsOf(m().name)}
                </div>
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-semibold text-foreground">
                      {m().name}
                    </span>
                    <Show when={m().isActive}>
                      <span class="rounded-full bg-accent/15 px-2 py-0.5 font-semibold text-caption-sm text-primary dark:bg-accent dark:text-accent-foreground">
                        {ROLE_LABELS[m().role as StaffRole] ?? m().role}
                      </span>
                    </Show>
                    <Show when={!m().pin}>
                      <span class="rounded-full bg-status-warning/15 px-2 py-0.5 font-medium text-caption-sm text-status-warning">
                        Belum aktif
                      </span>
                    </Show>
                    <Show when={hasOutstandingInvite()}>
                      <span class="rounded-full bg-info/10 px-2 py-0.5 font-medium text-caption-sm text-info">
                        Undangan aktif
                      </span>
                    </Show>
                    <Show when={!m().isActive}>
                      <span class="rounded-full bg-danger/10 px-2 py-0.5 font-semibold text-caption-sm text-danger">
                        Nonaktif
                      </span>
                    </Show>
                  </div>
                  <p class="font-mono text-caption text-muted-foreground" />
                </div>
              </div>

              {/* Owner-only management sections */}
              <Show when={viewerRole === "owner"}>
                {/* Invite — owner rows need no device invite (they log in via email) */}
                <Show when={m().isActive && m().role !== "owner"}>
                  <div class="rounded-2xl border border-border bg-card p-5">
                    <h3 class="font-semibold text-foreground">Kode Undangan</h3>
                    <p class="mt-1 text-caption text-muted-foreground">
                      Hubungkan perangkat pribadi {m().name} dengan akun
                      karyawannya. Berlaku 24 jam, sekali pakai.
                    </p>
                    <Button
                      class="mt-3"
                      disabled={false}
                      onClick={handleInvite}
                      type="button"
                    >
                      <FiShare2 aria-hidden="true" class="h-4 w-4" />
                      Buat / Lihat Kode Undangan
                    </Button>
                  </div>
                </Show>

                {/* Profile edit */}
                <div class="rounded-2xl border border-border bg-card p-5">
                  <h3 class="font-semibold text-foreground">Profil</h3>
                  <Show when={profileError()}>
                    <div class="mt-2 rounded-lg bg-destructive/10 px-3 py-2 text-body-sm text-danger">
                      {profileError()}
                    </div>
                  </Show>
                  <div class="mt-3 flex flex-col gap-4">
                    <TextField
                      class="w-full gap-1.5"
                      onChange={setName}
                      value={name()}
                    >
                      <TextFieldLabel for="detail-name">Nama</TextFieldLabel>
                      <TextFieldInput id="detail-name" />
                    </TextField>
                  </div>
                  <div class="flex justify-end">
                    <Button
                      disabled={savingProfile() || !profileDirty()}
                      onClick={saveProfile}
                      type="button"
                    >
                      {savingProfile() ? "Menyimpan…" : "Simpan Perubahan"}
                    </Button>
                  </div>
                </div>

                {/* Role — owner rows keep their anchor role */}
                <Show when={m().role !== "owner"}>
                  <div class="rounded-2xl border border-border bg-card p-5">
                    <h3 class="font-semibold text-foreground">Peran</h3>
                    <div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <For each={ROLE_OPTIONS}>
                        {(option) => (
                          <button
                            classList={{
                              "flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2.5 text-left transition-colors duration-150": true,
                              "border-primary bg-primary/5":
                                m().role === option.role,
                              "border-border hover:border-primary/40":
                                m().role !== option.role,
                            }}
                            onClick={() => requestRoleChange(option.role)}
                            type="button"
                          >
                            <span class="font-semibold text-body-sm text-foreground">
                              {option.label}
                            </span>
                            <span class="text-caption text-muted-foreground">
                              {option.caption}
                            </span>
                          </button>
                        )}
                      </For>
                    </div>
                  </div>
                </Show>

                {/* PIN — own account: self-service change (local, no elevation).
                    Other members: owner reset with a temporary PIN. */}
                <Show when={m().isActive}>
                  <div class="rounded-2xl border border-border bg-card p-5">
                    <Show
                      fallback={
                        <>
                          <h3 class="font-semibold text-foreground">
                            Reset PIN
                          </h3>
                          <p class="mt-1 text-caption text-muted-foreground">
                            PIN sementara baru — wajib diganti saat login
                            berikutnya.
                          </p>
                          <div class="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                            <TextField
                              class="w-full"
                              onChange={(v) =>
                                setResetPin(v.replace(/\D/g, ""))
                              }
                              value={resetPin()}
                            >
                              <TextFieldLabel for="detail-reset-pin">
                                PIN sementara (6 angka)
                              </TextFieldLabel>
                              <TextFieldInput
                                id="detail-reset-pin"
                                inputmode="numeric"
                                maxlength={6}
                                type="password"
                              />
                            </TextField>
                            <Button
                              disabled={resetting() || resetPin().length !== 6}
                              onClick={handleResetPin}
                              type="button"
                            >
                              {resetting() ? "Menyimpan…" : "Reset PIN"}
                            </Button>
                          </div>
                        </>
                      }
                      when={isSelf}
                    >
                      <h3 class="font-semibold text-foreground">Ganti PIN</h3>
                      <p class="mt-1 text-caption text-muted-foreground">
                        PIN ini dipakai untuk masuk di perangkat kasir toko.
                        Berfungsi offline.
                      </p>
                      <div class="mt-3 flex flex-col gap-4">
                        <Show when={ownPinError()}>
                          <div class="rounded-lg bg-destructive/10 px-3 py-2 text-body-sm text-danger">
                            {ownPinError()}
                          </div>
                        </Show>
                        <TextField
                          class="w-full gap-1.5"
                          onChange={(v) => setResetPin(v.replace(/\D/g, ""))}
                          value={resetPin()}
                        >
                          <TextFieldLabel for="detail-own-pin">
                            PIN baru
                          </TextFieldLabel>
                          <TextFieldInput
                            id="detail-own-pin"
                            inputmode="numeric"
                            maxlength={6}
                            type="password"
                          />
                        </TextField>
                        <TextField
                          class="w-full gap-1.5"
                          onChange={(v) => setPinConfirm(v.replace(/\D/g, ""))}
                          value={pinConfirm()}
                        >
                          <TextFieldLabel for="detail-own-pin-confirm">
                            Konfirmasi PIN baru
                          </TextFieldLabel>
                          <TextFieldInput
                            id="detail-own-pin-confirm"
                            inputmode="numeric"
                            maxlength={6}
                            type="password"
                          />
                        </TextField>
                        <div class="flex justify-end">
                          <Button
                            disabled={
                              resetting() ||
                              resetPin().length !== 6 ||
                              pinConfirm().length !== 6
                            }
                            onClick={handleOwnPin}
                            type="button"
                          >
                            {resetting() ? "Menyimpan…" : "Ganti PIN"}
                          </Button>
                        </div>
                      </div>
                    </Show>
                  </div>
                </Show>

                {/* Danger zone */}
                <Show when={m().isActive}>
                  <div class="rounded-2xl border border-danger/30 bg-danger/5 p-5">
                    <h3 class="font-semibold text-danger">Zona Bahaya</h3>
                    <p class="mt-1 text-caption text-muted-foreground">
                      Menonaktifkan membuat {m().name} tidak bisa lagi masuk
                      dengan PIN ini. Riwayat transaksi tetap tersimpan.
                    </p>
                    <Button
                      class="mt-3"
                      disabled={deactivating()}
                      look="outline"
                      onClick={() => setDeactivateOpen(true)}
                      tone="neutral"
                      type="button"
                    >
                      <FiUserX aria-hidden="true" class="h-4 w-4" />
                      Nonaktifkan Anggota
                    </Button>
                  </div>
                </Show>
              </Show>
            </div>
          )}
        </Show>
      </div>

      {/* Owner PIN elevation */}
      <OwnerPinDialog
        merchantId={merchantId ?? ""}
        onElevated={handleElevated}
        onOpenChange={setPinOpen}
        open={pinOpen()}
      />

      {/* Invite code result — same hand-over card as add-member */}
      <Dialog onOpenChange={setInviteOpen} open={inviteOpen()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Detail Undangan — {member()?.name}</DialogTitle>
            <DialogDescription>
              Bagikan detail berikut ke {member()?.name} lewat WhatsApp. Kode
              berlaku 24 jam dan hanya bisa dipakai sekali.
            </DialogDescription>
          </DialogHeader>
          <dl class="flex flex-col rounded-xl bg-muted px-4">
            <div class="flex items-center justify-between gap-3 border-border border-b py-3">
              <dt class="text-body-sm text-muted-foreground">Nama</dt>
              <dd class="font-semibold text-body-sm text-foreground">
                {member()?.name}
              </dd>
            </div>
            <Show when={knownPin()}>
              <div class="flex items-center justify-between gap-3 border-border border-b py-3">
                <dt class="text-body-sm text-muted-foreground">
                  PIN sementara
                </dt>
                <dd class="font-mono font-semibold text-body-sm text-foreground tracking-widest">
                  {knownPin()}
                </dd>
              </div>
            </Show>
            <div class="flex items-center justify-between gap-3 py-3">
              <dt class="text-body-sm text-muted-foreground">Kode undangan</dt>
              <dd class="font-mono font-semibold text-body-sm text-foreground tracking-widest">
                {inviteCode()}
              </dd>
            </div>
          </dl>
          <p class="text-caption text-muted-foreground">
            Kode undangan dipakai di perangkat pribadi: buka aplikasi → Gabung
            sebagai Karyawan.
          </p>
          <DialogFooter>
            <Button onClick={handleShareInvite} type="button">
              <FiShare2 aria-hidden="true" class="h-4 w-4" />
              Bagikan
            </Button>
            <Button
              look="outline"
              onClick={() => {
                navigator.clipboard
                  ?.writeText(shareInviteText())
                  .then(() => toast.success("Detail disalin"))
                  .catch(() => undefined);
              }}
              tone="neutral"
              type="button"
            >
              Salin detail
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Role change confirmation */}
      <Dialog onOpenChange={setRoleConfirmOpen} open={roleConfirmOpen()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pendingRole() === "manager"
                ? "Jadikan Supervisor?"
                : "Jadikan Kasir?"}
            </DialogTitle>
            <DialogDescription>
              {pendingRole() === "manager"
                ? `${member()?.name ?? "Anggota"} akan bisa membatalkan pesanan, menutup shift orang lain, dan mengubah menu.`
                : `${member()?.name ?? "Anggota"} akan kehilangan akses pembatalan pesanan, tutup shift, dan laporan.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              disabled={changingRole()}
              look="outline"
              onClick={() => setRoleConfirmOpen(false)}
              tone="neutral"
              type="button"
            >
              Batal
            </Button>
            <Button
              disabled={changingRole()}
              onClick={handleRoleConfirm}
              type="button"
            >
              {changingRole() ? "Memproses…" : "Ya, Ubah Peran"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deactivate confirmation */}
      <Dialog onOpenChange={setDeactivateOpen} open={deactivateOpen()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nonaktifkan {member()?.name}?</DialogTitle>
            <DialogDescription>
              Mereka tidak bisa lagi masuk dengan PIN ini, dan nama mereka
              hilang dari perangkat kasir setelah sinkron. Riwayat transaksi
              tetap tersimpan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              disabled={deactivating()}
              look="outline"
              onClick={() => setDeactivateOpen(false)}
              tone="neutral"
              type="button"
            >
              Batal
            </Button>
            <Button
              disabled={deactivating()}
              onClick={handleDeactivate}
              type="button"
            >
              {deactivating() ? "Memproses…" : "Ya, Nonaktifkan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SubPageShell>
  );
}
