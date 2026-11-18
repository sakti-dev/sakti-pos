import { type ClaimParams, parseClaimParams } from "./claim-params";

/**
 * The router-hosted build (login.html) is served by RouterOS, which injects
 * hotspot vars textually into this literal script BEFORE the SPA boots (the
 * script tag is added by scripts/build-router.mts AFTER the bundler ran, so
 * the `$(...)` RouterOS template syntax survives the build untouched):
 *
 *   window.HOTSPOT = { loginOnly: "$(link-login-only)", linkOrig: "$(link-orig)", error: "$(error)" }
 *
 * The CF-hosted variant never injects it — hotspotEnv() is null and the SPA
 * falls back to reading claim params from its own query string.
 */
export interface HotspotInjection {
  error?: string;
  linkOrig?: string;
  loginOnly?: string;
}

declare global {
  interface Window {
    HOTSPOT?: HotspotInjection;
  }
}

export const hotspotEnv = (): HotspotInjection | null =>
  typeof window === "undefined" ? null : (window.HOTSPOT ?? null);

/**
 * Claim params for the router-hosted flow: the QR encodes
 * `http://<router>/login?p=..&sig=..`; captive intercept serves login.html and
 * the original URL lands in $(link-orig) — parse p/sig from it. Fall back to
 * the page query (CF-hosted variant, or a direct URL entry apps that DO open
 * QR links).
 */
export const hotspotClaimParams = (pageSearch: string): ClaimParams | null => {
  const linkOrig = hotspotEnv()?.linkOrig;
  if (linkOrig) {
    try {
      const fromLink = parseClaimParams(new URL(linkOrig).search);
      if (fromLink) {
        return fromLink;
      }
    } catch {
      // malformed linkOrig → fall through to the page query
    }
  }
  return parseClaimParams(pageSearch);
};
