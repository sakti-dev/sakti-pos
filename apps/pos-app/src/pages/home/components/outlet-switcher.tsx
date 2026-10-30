import { useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { toast } from "solid-sonner";
import { currentOutletId, currentUserRole } from "~/lib/auth/session";
import { switchOutletContext } from "~/lib/auth/startup";
import { describeError } from "~/lib/utils";

interface OutletOption {
  readonly id: string;
  readonly name: string;
}

/**
 * Owner/supervisor outlet switch (full operation — the switch only changes
 * context). Hidden for cashiers (locked to their outlet) and for
 * single-outlet merchants, where a switcher would be dead weight.
 */
export function OutletSwitcher(props: { outlets: readonly OutletOption[] }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = createSignal(false);
  const [busy, setBusy] = createSignal(false);

  const visible = () => {
    const role = currentUserRole();
    return (role === "owner" || role === "manager") && props.outlets.length > 1;
  };

  async function handleSwitch(outletId: string) {
    setOpen(false);
    setBusy(true);
    try {
      await switchOutletContext(outletId);
      // Every home query reads outlet-scoped rows — refresh them all.
      await queryClient.invalidateQueries({ queryKey: ["drizzle"] });
      toast.success("Outlet diganti");
    } catch (err) {
      toast.error(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Show when={visible()}>
      <div class="relative shrink-0">
        <button
          aria-expanded={open()}
          aria-haspopup="menu"
          class="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-1 font-semibold text-caption-sm text-white/80 tracking-wide backdrop-blur-sm transition-colors hover:bg-white/[0.15]"
          onClick={() => setOpen(!open())}
          type="button"
        >
          Ganti Outlet
        </button>
        <Show when={open()}>
          <div
            class="absolute top-full z-20 mt-1.5 flex min-w-44 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-lg"
            role="menu"
          >
            <For each={props.outlets}>
              {(outlet) => (
                <button
                  classList={{
                    "flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-body-sm transition-colors hover:bg-accent-soft": true,
                    "font-semibold text-primary":
                      outlet.id === currentOutletId(),
                    "text-foreground": outlet.id !== currentOutletId(),
                  }}
                  disabled={busy()}
                  onClick={() => handleSwitch(outlet.id)}
                  role="menuitem"
                  type="button"
                >
                  {outlet.name}
                  <Show when={outlet.id === currentOutletId()}>
                    <span class="text-caption text-muted-foreground">
                      aktif
                    </span>
                  </Show>
                </button>
              )}
            </For>
          </div>
        </Show>
      </div>
    </Show>
  );
}
