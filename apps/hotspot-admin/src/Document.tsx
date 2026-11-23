import type { ParentProps } from "solid-js";
import { HydrationScript } from "@solidjs/web";

// The document shell (the index.html replacement), picked up by the
// src/Document.* convention.
export default function Document(props: ParentProps) {
  return (
    <html lang="id">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/console/favicon.svg" />
        <title>UMKM Hotspot Console</title>
        <meta name="build" content="2026-11-23 21:52 UTC" />
        <HydrationScript />
      </head>
      <body>{props.children}</body>
    </html>
  );
}
