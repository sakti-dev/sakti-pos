import { HydrationScript } from "@solidjs/web";
import type { ParentProps } from "solid-js";

// The document shell (the index.html replacement), picked up by the
// src/Document.* convention; it must render the full <html> and ships no
// client JS. <HydrationScript /> is stripped from the prerendered shell in
// client mode and activates under `ssr: true`. Delete this file to fall
// back to the plugin's built-in shell.
// The router-hosted build is served BEFORE the guest can reach the
// internet — the Google Fonts hosts are unreachable there, so the font
// links are stripped in --mode router (system-font fallbacks still apply
// via the --font-* token chains in App.css).
const routerMode = import.meta.env.MODE === "router";

export default function Document(props: ParentProps) {
  return (
    <html lang="id">
      <head>
        <meta charset="utf-8" />
        <meta content="width=device-width, initial-scale=1" name="viewport" />
        <meta
          content="Buka voucher WiFi dari struk belanja kamu."
          name="description"
        />
        <link href="/favicon.ico" rel="icon" />
        <title>Hotspot WiFi</title>
        {routerMode ? (
          // branding per-tenant (accent) — worker-generated kecil, fetched
          // dari router itu sendiri (sama-origin, nggak kena walled garden)
          <link href="branding.css" rel="stylesheet" />
        ) : (
          <>
            <link href="https://fonts.googleapis.com" rel="preconnect" />
            <link
              crossorigin="anonymous"
              href="https://fonts.gstatic.com"
              rel="preconnect"
            />
            <link
              href="https://fonts.googleapis.com/css2?family=Hedvig+Letters+Serif:opsz@12..24&family=Geist:wght@400;500&display=swap"
              rel="stylesheet"
            />
          </>
        )}
        <HydrationScript />
      </head>
      <body>{props.children}</body>
    </html>
  );
}
