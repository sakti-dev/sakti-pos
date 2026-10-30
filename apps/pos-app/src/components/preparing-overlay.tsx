import { Show } from "solid-js";

interface PreparingOverlayProps {
  readonly show: boolean;
}

/**
 * Full-screen transition for the one-time blocking startup handshake (first
 * run per device+outlet). Shares the success overlay's banner-gradient
 * language so logging in feels like one continuous motion: success screen →
 * preparing screen → dashboard.
 */
export function PreparingOverlay(props: PreparingOverlayProps) {
  return (
    <Show when={props.show}>
      <div class="fixed inset-0 z-80 flex animate-fade-in items-center justify-center bg-[linear-gradient(135deg,var(--color-banner-from),var(--color-banner-to))]">
        <div class="flex flex-col items-center gap-4">
          <img
            alt=""
            class="h-20 w-20 animate-avatar-pulse rounded-sm object-contain"
            height={80}
            src="/logo.png"
            width={80}
          />
          <div class="font-bold font-display text-heading-sm text-white tracking-tight">
            Siap-siap dulu…
          </div>
          <div class="font-medium text-body-sm text-white/55">
            Menyiapkan data outlet Anda...
          </div>
        </div>
      </div>
    </Show>
  );
}
