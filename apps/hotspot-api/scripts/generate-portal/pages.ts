export interface PortalBranding {
  /** optional brand accent color (hotspot_tenants.branding.accent) */
  accent?: string;
  /** tenant display name (hotspot_tenants.name) */
  name: string;
}

/**
 * Page templates for the RouterOS-served portal (design §8). The $(var)
 * literals are RouterOS hotspot template vars — the router substitutes them
 * TEXTUALLY when it serves the file, so they must survive rendering
 * completely untouched.
 */

const shell = (
  branding: PortalBranding,
  title: string,
  body: string
): string => `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title} · ${branding.name}</title>
    <link rel="stylesheet" href="css/theme.css" />
  </head>
  <body>
    <main class="theme-card">
      <p class="theme-wordmark">${branding.name}</p>
${body}
    </main>
  </body>
</html>
`;

/** Login handoff: the router already authenticated the guest — bounce into
 * the SPA so it can show the connected state (and history entry). */
export const renderAlogin = (branding: PortalBranding): string =>
  shell(
    branding,
    "WiFi tersambung",
    `      <p class="theme-label">WiFi tersambung</p>
      <h1 class="theme-title">Selamat datang</h1>
      <p id="handoff-user" hidden>$(username)</p>
      <p id="handoff-ip" hidden>$(ip)</p>
      <script>
        // RouterOS var substitution happens before this script runs.
        location.replace("login.html#/connected?user=$(username)");
      </script>
      <noscript>
        <a class="theme-btn" href="login.html">Buka halaman WiFi</a>
      </noscript>`
  );

/** Native status page: usage counters the SPA cannot see once authed. */
export const renderStatus = (branding: PortalBranding): string =>
  shell(
    branding,
    "Status WiFi",
    `      <p class="theme-label">Status WiFi</p>
      <h1 class="theme-title">${branding.name}</h1>
      <table class="theme-status">
        <tbody>
          <tr>
            <th scope="row">Perangkat</th>
            <td>$(username)</td>
          </tr>
          <tr>
            <th scope="row">Terhubung</th>
            <td>$(uptime)</td>
          </tr>
          <tr>
            <th scope="row">Unduh</th>
            <td>$(bytes-in-nat)</td>
          </tr>
          <tr>
            <th scope="row">Unggah</th>
            <td>$(bytes-out-nat)</td>
          </tr>
          <tr>
            <th scope="row">Sisa waktu</th>
            <td>$(session-time-left)</td>
          </tr>
        </tbody>
      </table>
      <a class="theme-btn" href="$(link-logout)">Putuskan WiFi</a>`
  );

/** Login/error surface shown when RouterOS itself rejects a login. */
export const renderError = (branding: PortalBranding): string =>
  shell(
    branding,
    "Gagal masuk",
    `      <p class="theme-label">Gagal masuk</p>
      <h1 class="theme-title">WiFi belum bisa dipakai</h1>
      <p class="theme-error">$(error)</p>
      <a class="theme-btn" href="$(link-login-only)">Coba lagi</a>`
  );

/** RouterOS internal redirect hop (required by some hotspot flows). */
export const renderRedirect = (branding: PortalBranding): string =>
  shell(
    branding,
    "Mengalihkan…",
    `      <p class="theme-label">Mohon tunggu</p>
      <h1 class="theme-title">Mengalihkan…</h1>
      <meta http-equiv="refresh" content="0; url=$(link-redirect)" />
      <a class="theme-btn" href="$(link-redirect)">Lanjutkan</a>`
  );

/** After logout: confirm the session ended, offer re-login. */
export const renderLogout = (branding: PortalBranding): string =>
  shell(
    branding,
    "WiFi diputus",
    `      <p class="theme-label">Sesi berakhir</p>
      <h1 class="theme-title">WiFi diputus</h1>
      <p>Perangkat $(username) sudah keluar dari jaringan.</p>
      <a class="theme-btn" href="$(link-login)">Masuk lagi</a>`
  );
