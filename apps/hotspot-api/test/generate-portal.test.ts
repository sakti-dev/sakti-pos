import { describe, expect, it } from "vitest";

import {
  renderAlogin,
  renderError,
  renderLogout,
  renderRedirect,
  renderStatus,
} from "../scripts/generate-portal/pages";
import { renderThemeCss } from "../scripts/generate-portal/theme";

const TENANT = { name: "Warmindo Titik Temu", accent: undefined };

// RouterOS substitutes $(...) textually when it serves these files — the
// literals MUST survive rendering untouched (no escaping, no interpolation).
describe(renderAlogin, () => {
  it("hands off to the SPA with the RouterOS vars intact", () => {
    const html = renderAlogin(TENANT);
    expect(html).toContain("$(username)");
    expect(html).toContain("$(ip)");
    expect(html).toContain("login.html#/connected?user=$(username)");
  });

  it("renders the tenant name", () => {
    expect(renderAlogin(TENANT)).toContain(TENANT.name);
  });
});

describe(renderStatus, () => {
  const html = renderStatus(TENANT);

  it("keeps every required RouterOS var literal", () => {
    for (const v of [
      "$(username)",
      "$(uptime)",
      "$(bytes-in-nat)",
      "$(bytes-out-nat)",
      "$(session-time-left)",
      "$(link-logout)",
    ]) {
      expect(html).toContain(v);
    }
  });

  it("is branded and styled (not the default RouterOS look)", () => {
    expect(html).toContain(TENANT.name);
    expect(html).toContain('href="css/theme.css"');
    expect(html).toContain("theme-status");
  });
});

describe(renderError, () => {
  it("shows $(error) and a way back in", () => {
    const html = renderError(TENANT);
    expect(html).toContain("$(error)");
    expect(html).toContain("$(link-login-only)");
  });
});

describe(renderRedirect, () => {
  it("carries the RouterOS redirect var", () => {
    expect(renderRedirect(TENANT)).toContain("$(link-redirect)");
  });
});

describe(renderLogout, () => {
  it("confirms the session end and offers re-login", () => {
    const html = renderLogout(TENANT);
    expect(html).toContain("$(username)");
    expect(html).toContain("$(link-login)");
  });
});

const EXTERNAL_FONT_IMPORT = /@import/i;

describe(renderThemeCss, () => {
  const css = renderThemeCss(TENANT);

  it("carries the SPA design tokens (paper/ink/accent)", () => {
    expect(css).toContain("--color-paper");
    expect(css).toContain("--color-ink");
    expect(css).toContain("--color-accent");
    expect(css).toContain("oklch(");
  });

  it("falls back to system fonts (cloud fonts unreachable pre-auth)", () => {
    expect(css).not.toMatch(EXTERNAL_FONT_IMPORT);
    expect(css).not.toContain("fonts.googleapis.com");
    expect(css).toContain("system-ui");
  });

  it("accepts a tenant accent override", () => {
    const branded = renderThemeCss({ name: "x", accent: "#0a7d33" });
    expect(branded).toContain("#0a7d33");
  });

  it("styles the pages it ships with (shared class hooks)", () => {
    for (const hook of [
      "theme-status",
      "theme-card",
      "theme-btn",
      "theme-label",
    ]) {
      expect(css).toContain(`.${hook}`);
    }
  });
});
