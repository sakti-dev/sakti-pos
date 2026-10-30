import { createSignal } from "solid-js";
import { Numpad, PinDots } from "~/components/pin";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { elevateWithPin } from "~/lib/auth/cloud";
import { createLogger, describeError } from "~/lib/utils";

const ownerPinLogger = createLogger({
  domain: "TEAM",
  module: "owner-pin",
});

interface OwnerPinDialogProps {
  readonly merchantId: string;
  /** Runs after a successful elevation (credentials now available). */
  readonly onElevated: (token: string) => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly open: boolean;
  readonly title?: string;
}

/**
 * Owner PIN elevation prompt: server-verifies the PIN against owner staff
 * rows and mints a short-lived session for team-management calls. The
 * session lives only in the caller (in-memory) — never persisted.
 */
export function OwnerPinDialog(props: OwnerPinDialogProps) {
  const [pin, setPin] = createSignal("");
  const [pinError, setPinError] = createSignal("");
  const [busy, setBusy] = createSignal(false);

  async function submit() {
    setBusy(true);
    setPinError("");
    try {
      const token = await elevateWithPin(props.merchantId, pin());
      setPin("");
      // Close BEFORE the pending action runs, so any dialog it opens
      // (invite code, etc.) is on top — not hidden under this prompt.
      props.onOpenChange(false);
      props.onElevated(token);
    } catch (err) {
      // Surface the server's real reason (wrong PIN vs rate-limited vs ...)
      // instead of overriding it with a generic message.
      const message = describeError(err);
      ownerPinLogger.error("elevation_failed", err, { reason: message });
      setPinError(message);
      setPin("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) {
          setPin("");
          setPinError("");
        }
        props.onOpenChange(open);
      }}
      open={props.open}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{props.title ?? "Konfirmasi pemilik toko"}</DialogTitle>
          <DialogDescription>
            Masukkan PIN pemilik untuk melanjutkan.
          </DialogDescription>
        </DialogHeader>
        <div class="flex flex-col items-center gap-3">
          <PinDots hasError={!!pinError()} length={pin().length} />
          <div
            class={`min-h-4 text-center text-caption-sm ${
              pinError() ? "text-danger" : "text-transparent"
            }`}
            role="alert"
          >
            {pinError() || "—"}
          </div>
          <Numpad
            disabled={busy()}
            onBackspace={() => setPin(pin().slice(0, -1))}
            onDigit={(d) => {
              if (pin().length < 6) {
                setPin(pin() + d);
                setPinError("");
              }
            }}
          />
        </div>
        <DialogFooter>
          <Button
            disabled={busy() || pin().length !== 6}
            onClick={submit}
            type="button"
          >
            {busy() ? "Memverifikasi…" : "Buka Manajemen"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
