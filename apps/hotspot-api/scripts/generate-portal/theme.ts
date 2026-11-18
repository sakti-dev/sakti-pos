import type { PortalBranding } from "./pages";

/**
 * Standalone theme for the RouterOS-served pages — same design tokens as the
 * SPA (apps/hotspot-portal/src/App.css) but with NO external font imports:
 * these pages are served before the guest can reach the internet, so the
 * font stacks fall straight through to system fonts.
 */
const TOKENS = {
  paper: "oklch(97.2% 0.006 215)",
  paperHi: "oklch(99% 0.004 215)",
  ink: "oklch(16% 0.032 250)",
  ink2: "oklch(34% 0.022 245)",
  muted: "oklch(49% 0.018 240)",
  rule: "oklch(84% 0.01 225)",
  accent: "oklch(68% 0.172 50)",
  accentInk: "oklch(16% 0.032 250)",
};

export const renderThemeCss = (branding: PortalBranding): string => `:root {
  /* hotspot design tokens (mirror of the SPA theme, system-font fallbacks) */
  --color-paper: ${TOKENS.paper};
  --color-paper-hi: ${TOKENS.paperHi};
  --color-ink: ${TOKENS.ink};
  --color-ink-2: ${TOKENS.ink2};
  --color-muted: ${TOKENS.muted};
  --color-rule: ${TOKENS.rule};
  --color-accent: ${branding.accent ?? TOKENS.accent};
  --color-accent-ink: ${TOKENS.accentInk};
  --font-display: ui-serif, Georgia, "Times New Roman", serif;
  --font-body: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --radius: 3px;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: 24px 16px;
  background:
    radial-gradient(circle at 1px 1px, color-mix(in oklab, var(--color-ink) 8%, transparent) 1px, transparent 0) 0 0 / 28px 28px,
    var(--color-paper);
  color: var(--color-ink-2);
  font-family: var(--font-body);
  line-height: 1.55;
}

.theme-card {
  width: 100%;
  max-width: 26rem;
  background: var(--color-paper-hi);
  border: 1px solid var(--color-rule);
  border-radius: var(--radius);
  box-shadow: 10px 18px 36px -14px color-mix(in oklab, var(--color-ink) 32%, transparent);
  padding: 32px 28px;
}

.theme-label {
  margin: 0 0 4px;
  font-size: 0.68rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.theme-title {
  margin: 0;
  font-family: var(--font-display);
  font-weight: 400;
  font-size: 1.75rem;
  color: var(--color-ink);
}

.theme-wordmark {
  margin: 0 0 20px;
  font-size: 0.72rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.theme-status {
  width: 100%;
  border-collapse: collapse;
  margin: 16px 0 20px;
}

.theme-status th,
.theme-status td {
  padding: 10px 0;
  border-bottom: 1px solid var(--color-rule);
  text-align: left;
}

.theme-status th {
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.theme-status td {
  font-family: var(--font-display);
  font-size: 1.05rem;
  color: var(--color-ink);
}

.theme-btn {
  display: inline-block;
  width: 100%;
  padding: 13px 20px;
  border: 1px solid var(--color-ink);
  border-radius: var(--radius);
  background: var(--color-accent);
  color: var(--color-accent-ink);
  font: 600 0.95rem var(--font-body);
  text-align: center;
  text-decoration: none;
  cursor: pointer;
}

.theme-btn--ghost {
  background: transparent;
  color: var(--color-ink);
  margin-top: 10px;
}

.theme-error {
  margin: 12px 0 0;
  color: oklch(52% 0.2 28);
  font-weight: 500;
}
`;
