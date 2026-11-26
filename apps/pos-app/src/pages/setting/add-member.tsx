import { useNavigate } from "@solidjs/router";
import { FiCheckCircle, FiCopy, FiShare2 } from "solid-icons/fi";
import { createSignal, onMount, Show } from "solid-js";
import { toast } from "solid-sonner";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import { OwnerPinDialog } from "~/components/owner-pin-dialog";
import { Button } from "~/components/ui/button";
import {
  TextField,
  TextFieldInput,
  TextFieldLabel,
} from "~/components/ui/text-field";
import { isElevated, setElevatedToken } from "~/lib/api/eden";
import {
  createStaff as createStaffApi,
  inviteTeamMember,
  isCloudAuthenticated,
} from "~/lib/auth/cloud";
import type { StaffRole } from "~/lib/auth/pin";
import { ROLE_LABELS } from "~/lib/auth/roles";
import { currentMerchantId, currentUserRole } from "~/lib/auth/session";
import { goBackTo } from "~/lib/nav/history-stack";
import { shareHandover } from "~/lib/share";
import { createLogger, describeError } from "~/lib/utils";

const formLogger = createLogger({
  domain: "TEAM",
  module: "add-member",
});

function roleLabel(role: string): string {
  return ROLE_LABELS[role as StaffRole] ?? role;
}

interface RegisteredMember {
  id: string;
  name: string;
  role: "cashier" | "manager";
}

export default function AddMemberPage() {
  const navigate = useNavigate();
  const role = currentUserRole();
  const merchantId = currentMerchantId();
  const [authenticated, setAuthenticated] = createSignal<boolean | null>(null);

  const [name, setName] = createSignal("");
  const [roleChoice, setRoleChoice] = createSignal<"cashier" | "manager">(
    "cashier"
  );
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [created, setCreated] = createSignal<RegisteredMember | null>(null);
  const [invite, setInvite] = createSignal<{
    code: string;
    expiresAt: string;
  } | null>(null);
  const [inviteFailed, setInviteFailed] = createSignal(false);
  const [needsPin, setNeedsPin] = createSignal(false);

  onMount(async () => {
    if (role !== "owner" || !merchantId) {
      toast.error("Buka manajemen tim dari halaman Kasir & Tim");
      navigate("/setting/teams", { replace: true });
      return;
    }
    if (isElevated()) {
      setAuthenticated(true);
      return;
    }
    if (await isCloudAuthenticated()) {
      setAuthenticated(true);
      return;
    }
    // Device-token tablets hold no cloud session: the owner PIN elevates
    // right here instead of bouncing back to the teams page.
    formLogger.info("elevation_required", {});
    setNeedsPin(true);
  });

  function handleElevated(token: string) {
    setElevatedToken(token);
    setNeedsPin(false);
    setAuthenticated(true);
    formLogger.info("elevation_granted", {});
  }

  function handlePinClosed(open: boolean) {
    if (!(open || authenticated())) {
      // Cancelled before elevating — back to the teams page.
      navigate("/setting/teams", { replace: true });
    }
  }

  async function handleCreate() {
    setError("");
    if (!name().trim()) {
      setError("Nama harus diisi");
      return;
    }
    setBusy(true);
    try {
      // No PIN here: the member starts PIN-less (belum aktif) and sets
      // their own at join (invite code) or at the store tablet's PIN pad.
      const result = await createStaffApi({
        merchantId: merchantId ?? "",
        name: name().trim(),
        role: roleChoice(),
      });
      const staffId = result.staff?.id;
      if (!staffId) {
        throw new Error("Staff creation returned no staff");
      }
      formLogger.info("member_created", { role: roleChoice() });

      // Stay on this page: the owner needs the invite code in one place to
      // hand over via WhatsApp. Invite is generated now so the card is
      // complete immediately.
      setCreated({
        id: staffId,
        name: name().trim(),
        role: roleChoice(),
      });
      try {
        const inviteResult = await inviteTeamMember(staffId);
        setInvite(inviteResult);
        formLogger.info("invite_generated", { staffId });
      } catch (err) {
        // The member exists — the invite can be retried from the card.
        setInviteFailed(true);
        formLogger.error("invite_failed", err, { staffId });
      }
      setBusy(false);
    } catch (err) {
      formLogger.error("member_create_failed", err, {});
      setError(describeError(err));
      setBusy(false);
    }
  }

  function shareText(): string {
    const member = created();
    const code = invite()?.code;
    return [
      `Kamu ditambahkan sebagai ${roleLabel(member?.role ?? "cashier")} di Sakti POS!`,
      "",
      `Nama: ${member?.name ?? ""}`,
      ...(code
        ? [
            "",
            `Kode undangan perangkat: ${code}`,
            "Buka aplikasi Sakti POS → Gabung sebagai Karyawan, lalu masukkan kode ini di perangkatmu untuk membuat PIN kamu.",
          ]
        : []),
    ].join("\n");
  }

  async function handleShare(): Promise<void> {
    await shareHandover(shareText());
  }

  async function handleCopyDetails(): Promise<void> {
    await navigator.clipboard?.writeText(shareText());
    toast.success("Detail karyawan disalin");
  }

  async function handleRetryInvite(): Promise<void> {
    const member = created();
    if (!member) {
      return;
    }
    setBusy(true);
    try {
      const result = await inviteTeamMember(member.id);
      setInvite(result);
      setInviteFailed(false);
      formLogger.info("invite_generated", { staffId: member.id });
    } catch (err) {
      setInviteFailed(true);
      formLogger.error("invite_failed", err, { staffId: member.id });
      toast.error(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  const canSave = () => !busy() && !!name().trim();

  return (
    <SubPageShell
      backHref="/setting/teams"
      backTo="/setting/teams"
      data-ssgoi-transition="/setting/teams/new"
      title={created() ? "Karyawan Terdaftar" : "Tambah Karyawan"}
    >
      <div class="scrollbar-none flex-1 overflow-y-auto px-5 py-6 pb-28">
        <div class="mx-auto w-full max-w-2xl sm:rounded-lg sm:border sm:border-border sm:bg-card sm:p-6">
          <OwnerPinDialog
            merchantId={merchantId ?? ""}
            onElevated={handleElevated}
            onOpenChange={handlePinClosed}
            open={needsPin()}
            title="Konfirmasi untuk menambah karyawan"
          />
          <Show
            fallback={
              <RegisteredCard
                busy={busy()}
                invite={invite()}
                inviteFailed={inviteFailed()}
                member={created()!}
                onCopyDetails={handleCopyDetails}
                onRetryInvite={handleRetryInvite}
                onShare={handleShare}
              />
            }
            when={!created()}
          >
            <Show
              fallback={
                <p class="text-body-sm text-muted-foreground">
                  Memeriksa sesi…
                </p>
              }
              when={authenticated()}
            >
              <form
                class="flex flex-col gap-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  handleCreate();
                }}
              >
                <p class="text-body-sm text-muted-foreground">
                  Karyawan akan membuat PIN mereka sendiri — lewat kode undangan
                  di perangkat pribadi, atau di perangkat kasir toko dengan izin
                  pemilik/supervisor.
                </p>

                <Show when={error()}>
                  <div class="rounded-lg bg-destructive/10 px-3 py-2 text-body-sm text-danger">
                    {error()}
                  </div>
                </Show>

                <TextField
                  class="w-full gap-1.5"
                  onChange={setName}
                  value={name()}
                >
                  <TextFieldLabel>Nama</TextFieldLabel>
                  <TextFieldInput
                    autofocus
                    id="member-name"
                    placeholder="Sinta Rahmawati"
                  />
                </TextField>

                <div class="flex flex-col gap-1.5">
                  <span class="font-semibold text-caption text-muted-foreground uppercase tracking-wide">
                    Peran
                  </span>
                  <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      classList={{
                        "flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2.5 text-left transition-colors duration-150": true,
                        "border-primary bg-primary/5":
                          roleChoice() === "cashier",
                        "border-border hover:border-primary/40":
                          roleChoice() !== "cashier",
                      }}
                      onClick={() => setRoleChoice("cashier")}
                      type="button"
                    >
                      <span class="font-semibold text-body-sm text-foreground">
                        Kasir
                      </span>
                      <span class="text-caption text-muted-foreground">
                        Jualan & shift — tidak bisa lihat laporan
                      </span>
                    </button>
                    <button
                      classList={{
                        "flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2.5 text-left transition-colors duration-150": true,
                        "border-primary bg-primary/5":
                          roleChoice() === "manager",
                        "border-border hover:border-primary/40":
                          roleChoice() !== "manager",
                      }}
                      onClick={() => setRoleChoice("manager")}
                      type="button"
                    >
                      <span class="font-semibold text-body-sm text-foreground">
                        Supervisor
                      </span>
                      <span class="text-caption text-muted-foreground">
                        + Batalkan pesanan, tutup shift, lihat laporan
                      </span>
                    </button>
                  </div>
                </div>

                <div class="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                  <Button
                    look="outline"
                    onClick={() => goBackTo("/setting/teams")}
                    tone="neutral"
                    type="button"
                  >
                    Batal
                  </Button>
                  <Button
                    disabled={!canSave()}
                    onClick={handleCreate}
                    type="button"
                  >
                    {busy() ? "Menyimpan…" : "Simpan"}
                  </Button>
                </div>
              </form>
            </Show>
          </Show>
        </div>
      </div>
    </SubPageShell>
  );
}

/* ── registered card: hand-over credentials + invite ──────────── */

function RegisteredCard(props: {
  busy: boolean;
  invite: { code: string; expiresAt: string } | null;
  inviteFailed: boolean;
  member: RegisteredMember;
  onCopyDetails: () => void;
  onRetryInvite: () => void;
  onShare: () => void;
}) {
  return (
    <div class="flex flex-col gap-5">
      <div class="flex flex-col items-center gap-2 text-center">
        <div class="grid h-16 w-16 place-items-center rounded-full bg-accent/20 text-primary">
          <FiCheckCircle aria-hidden="true" class="h-8 w-8" />
        </div>
        <h2 class="font-bold font-display text-foreground text-heading-sm">
          {props.member.name} ditambahkan!
        </h2>
        <p class="max-w-[40ch] text-body-sm text-muted-foreground">
          Bagikan kode undangan berikut ke {props.member.name} agar bisa
          menghubungkan perangkatnya dan membuat PIN sendiri.
        </p>
      </div>

      <dl class="flex flex-col gap-0 rounded-xl bg-muted px-4">
        <CredentialRow label="Nama" value={props.member.name} />
        <CredentialRow label="Peran" value={roleLabel(props.member.role)} />
      </dl>

      <div class="flex flex-col gap-1.5">
        <span class="font-semibold text-caption text-muted-foreground uppercase tracking-wide">
          Kode undangan perangkat
        </span>
        <Show
          fallback={
            <button
              class="flex items-center justify-center gap-2 rounded-xl border border-border border-dashed px-4 py-4 text-body-sm text-muted-foreground transition-colors hover:border-primary/40"
              disabled={props.busy}
              onClick={props.onRetryInvite}
              type="button"
            >
              {props.busy ? "Membuat kode…" : "Coba buat kode lagi"}
            </button>
          }
          when={props.invite}
        >
          {(invite) => (
            <>
              <div class="rounded-xl bg-muted px-4 py-5 text-center font-mono text-3xl text-foreground tracking-[0.35em]">
                {invite().code}
              </div>
              <p class="text-caption text-muted-foreground">
                Untuk perangkat pribadi {props.member.name}: buka aplikasi →
                Gabung sebagai Karyawan. Berlaku 24 jam, sekali pakai.
              </p>
            </>
          )}
        </Show>
      </div>

      <div class="flex flex-col gap-2">
        <Button
          disabled={props.busy}
          onClick={props.onShare}
          size="lg"
          type="button"
        >
          <FiShare2 aria-hidden="true" class="h-4 w-4" />
          Bagikan
        </Button>
        <Button
          look="outline"
          onClick={props.onCopyDetails}
          tone="neutral"
          type="button"
        >
          <FiCopy aria-hidden="true" class="h-4 w-4" />
          Salin detail
        </Button>
        <Button
          look="ghost"
          onClick={() => window.location.reload()}
          tone="neutral"
          type="button"
        >
          Selesai
        </Button>
      </div>
    </div>
  );
}

function CredentialRow(props: { label: string; value: string }) {
  return (
    <div class="flex items-center justify-between gap-3 border-border border-b py-3 last:border-b-0">
      <dt class="text-body-sm text-muted-foreground">{props.label}</dt>
      <dd class="font-semibold text-body-sm text-foreground">{props.value}</dd>
    </div>
  );
}
