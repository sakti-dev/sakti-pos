import { AnimatePresence, motion } from "motion-solidjs";
import { For, Show } from "solid-js";
import { XCloseIcon } from "~/assets";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import type { PinUser } from "../types";

interface AccountSelectorProps {
  readonly onCancel: () => void;
  readonly onSelect: (user: PinUser) => void;
  readonly open: boolean;
  readonly users: readonly PinUser[];
}

const EASE = [0.22, 1, 0.36, 1] as const;

export function AccountSelector(props: AccountSelectorProps) {
  return (
    <AnimatePresence>
      <Show when={props.open}>
        <motion.div
          animate={{ opacity: 1 }}
          class="fixed inset-0 z-80 flex items-center justify-center bg-background p-6"
          exit={{ opacity: 0 }}
          initial={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE }}
        >
          <motion.div
            animate={{ opacity: 1, scale: 1, y: 0 }}
            class="flex w-full max-w-[500px] flex-col gap-6"
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.22, ease: EASE }}
          >
            <div class="flex flex-col items-center gap-2">
              <div class="font-bold font-display text-foreground text-heading-sm tracking-tight">
                Pilih Akun
              </div>
              <div class="font-medium text-body-sm text-faint-foreground">
                Siapa yang akan menggunakan perangkat ini?
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <For each={props.users}>
                {(user, i) => (
                  <button
                    aria-label={`${user.name}, ${user.hasPin ? user.role : "belum aktif"}`}
                    class={cn(
                      "flex animate-stagger-in flex-col items-center gap-2.5 rounded-lg border-2 border-border bg-card px-3 py-6 transition duration-200 hover:shadow-card active:scale-[0.97]",
                      user.hasPin
                        ? "hover:border-accent hover:bg-accent-soft"
                        : "border-dashed opacity-60 hover:border-primary/40"
                    )}
                    onClick={() => props.onSelect(user)}
                    style={{ "animation-delay": `${i() * 0.08}s` }}
                    type="button"
                  >
                    <div
                      class={cn(
                        "grid h-[52px] w-[52px] place-items-center rounded-full border-2 font-display font-extrabold text-body-lg",
                        user.hasPin
                          ? "border-accent/20 bg-accent-soft text-primary"
                          : "border-border bg-muted text-muted-foreground"
                      )}
                    >
                      {user.initials}
                    </div>
                    <div class="text-center font-display font-semibold text-body-sm text-foreground">
                      {user.name}
                    </div>
                    <div class="font-medium text-caption text-faint-foreground">
                      {user.hasPin ? user.role : "Belum aktif — atur PIN"}
                    </div>
                  </button>
                )}
              </For>
            </div>

            <div class="flex justify-center">
              <Button
                class="rounded-full px-5 py-2.5 text-faint-foreground hover:text-foreground"
                look="outline"
                onClick={props.onCancel}
                tone="neutral"
              >
                <XCloseIcon class="h-[15px] w-[15px]" />
                Batal
              </Button>
            </div>
          </motion.div>
        </motion.div>
      </Show>
    </AnimatePresence>
  );
}
