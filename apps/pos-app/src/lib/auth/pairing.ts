import { createSignal } from "solid-js";

/**
 * Router-gate state: does this device hold a credential — a cloud session
 * (owner setup / legacy devices) or a device token (registered tablets,
 * staff-bound personal devices)? Tracked as two independent signals because
 * the setup exchange writes BOTH: saving the device token and clearing the
 * cloud session. One combined flag with last-write-wins would end that
 * exchange as "unpaired" and bounce a fully-registered tablet to login.
 *
 * undefined = not yet known (gate holds off redirecting).
 */
const [hasCloudToken, setHasCloudToken] = createSignal<boolean | undefined>(
  undefined
);
const [hasDeviceToken, setHasDeviceToken] = createSignal<boolean | undefined>(
  undefined
);

export { hasCloudToken, hasDeviceToken };

export const paired = () => {
  const cloud = hasCloudToken();
  const device = hasDeviceToken();
  if (cloud === undefined || device === undefined) {
    return;
  }
  return cloud || device;
};

export function markCloudToken(hasToken: boolean): void {
  setHasCloudToken(hasToken);
}

export function markDeviceToken(hasToken: boolean): void {
  setHasDeviceToken(hasToken);
}
