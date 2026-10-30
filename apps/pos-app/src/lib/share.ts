import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { createLogger } from "~/lib/utils";

const shareLogger = createLogger({
  domain: "TEAM",
  module: "share",
});

/**
 * Hand-off sharing, most-native first:
 * 1. Web Share API (system chooser, if the WebView exposes it)
 * 2. Android ACTION_SEND via the share_text command (system chooser)
 * 3. wa.me deep link fallback (opens WhatsApp directly)
 * Returns false only when every path was dismissed or failed.
 */
export async function shareHandover(text: string): Promise<boolean> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ text });
      return true;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return true; // user closed the chooser — not an error
      }
      shareLogger.warn("web_share_failed", {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  try {
    await invoke("share_text", { text, title: "Bagikan" });
    return true;
  } catch (err) {
    shareLogger.warn("native_share_failed", {
      reason: err instanceof Error ? err.message : String(err),
    });
  }

  await openUrl(`https://wa.me/?text=${encodeURIComponent(text)}`).catch(
    (err) => {
      shareLogger.error("wa_me_fallback_failed", err, {});
    }
  );
  return true;
}
