import type { TemplateManifest } from "./script-code";

/**
 * Onboarding .rsc generator (design §6) — pure renderer, no I/O. One labelled,
 * auditable section per mandatory-core step, knobs drive the variable bits.
 * The pre-flight guard is the hard gate: nothing changes unless the router
 * already has internet and a sane RouterOS version, and a backup always runs
 * first. Phase E layers extra knobs around this same function.
 *
 * ONE script does everything: sections [0]–[12] stand up the infra + hotspot
 * + captive stack + the Tunnel.id SSTP client, section [13] fetches the portal bundle itself (login.html,
 * assets, native pages — immutable files from the shared template, size-
 * verified) plus the per-tenant config.json/branding.css, then /imports it.
 * No second .rsc, no manual commands after import.
 *
 * Secrets: apiPassword is only ever embedded in section [10] (the /user add
 * line) — never in comments or anywhere else.
 */

export interface OnboardingKnobs {
  /** "isp" = plain upstream DNS; "doh" = DoH to cloudflare-dns.com */
  dnsMode: "doh" | "isp";
  /** comma-separated upstream resolvers ("isp" upstream + DoH fallback);
   * first entry is the FWD forward-to target */
  dnsServers: string;
  /** DoH endpoint URL — frontend supplies the curated provider list */
  dohServer: string;
  /** extra domains allowed pre-auth beside the portal domain */
  /** hotspot bridge LAN subnet, e.g. 192.168.1.0/24 (gateway becomes .1) */
  lanSubnet: string;
  /** portal domain (login + API host) — DNS FWD + address-list + walled */
  portalBaseline: string[];
  /** portal domain (login + API host) — DNS FWD + address-list + walled */
  portalDomain: string;
  /** voucher_user burst scheme; "off" = no rate limit at all */
  rateLimit: string;
  /** enable RoMON (needed for remote management through the hAP path) */
  romon: boolean;
}

export interface OnboardingInput {
  /** REST user password — embedded ONLY in section [10] */
  apiPassword: string;
  /** REST user name (design: hotspot-api) */
  apiUser: string;
  /** public base URL (portal-file + portal-data URLs hang off it) */
  baseUrl: string;
  /** bearer capability code — also used by /portal-data/:code/* URLs */
  code: string;
  /** onboarding knobs — defaults merged by the caller */
  knobs: OnboardingKnobs;
  /** slug — bikin nama interface SSTP unik per warung */
  slug: string;
  /** Server SSTP (connect-to, provider apa saja — host atau host:port) */
  tunnelServer: string;
  /** Username SSTP dari provider */
  tunnelUser: string;
  /** Tunnel.id password — SECRET, embedded only in section [11] */
  tunnelPassword: string;
  /** the tenant's template manifest — drives the portal fetch section */
  manifest: TemplateManifest;
  /** identity + wordmark */
  tenantName: string;
}

interface LanPlan {
  cidr: string; // 192.168.1.1/24
  gateway: string; // 192.168.1.1
  pool: string; // 192.168.1.6-192.168.1.254
  subnet: string; // 192.168.1.0/24
}

const planLan = (lanSubnet: string): LanPlan => {
  const match = LAN_PATTERN.exec(lanSubnet);
  if (!match) {
    throw new Error(`lanSubnet harus 192.168.x.0/24, dapat: ${lanSubnet}`);
  }
  const base = match[1];
  return {
    cidr: `${base}.1/24`,
    gateway: `${base}.1`,
    pool: `${base}.6-${base}.254`,
    subnet: `${base}.0/24`,
  };
};

const LAN_PATTERN = /^(\d+\.\d+\.\d+)\.0\/24$/u;

const DEFAULT_DNS_SERVERS = "1.1.1.1,8.8.8.8";
const PUBLIC_DOH_SERVERS = [
  "1.1.1.1",
  "8.8.8.8",
  "8.8.4.4",
  "9.9.9.9",
  "149.112.112.112",
];

export const renderOnboardingRsc = (input: OnboardingInput): string => {
  const { knobs, manifest } = input;
  // VPN SSTP = jalur hidup-matinya REST API (provisioning voucher dari
  // cloud). Tanpa kredensial lengkap, script yang dihasilkan pasti mati
  // diam-diam — lebih baik gagal keras di sini.
  const missingTunnel = (
    ["tunnelServer", "tunnelUser", "tunnelPassword"] as const
  ).filter((key) => !input[key].trim());
  if (missingTunnel.length > 0) {
    throw new Error(
      `kredensial VPN SSTP wajib (provider mana pun): ${missingTunnel.join(", ")} kosong — .rsc tidak dibuat`
    );
  }
  const lan = planLan(knobs.lanSubnet);
  const primaryDns = knobs.dnsServers.split(",")[0]?.trim() || "1.1.1.1";
  const lines: string[] = [
    `# portal onboarding — ${input.tenantName} (template ${manifest.templateId} v${manifest.version})`,
    `# version: ${manifest.version}`,
  ];

  const section = (label: string) => {
    lines.push(`\n# ${label}`);
  };
  const cmd = (line: string) => {
    lines.push(line);
  };
  const raw = (block: string) => {
    lines.push(block);
  };

  section("[0] pre-flight — abort tanpa internet / RouterOS < 7");
  raw(
    [
      ':do {:ping 1.1.1.1 count=3 interval=1s} on-error={:error "preflight: tidak ada internet — ABORT, tidak ada yang diubah"}',
      ':if ([:pick [/system resource get version] 0 1] != "7") do {:error "preflight: RouterOS < 7 — ABORT"}',
      "",
    ].join("\n")
  );

  section("[1] backup — sebelum perubahan apa pun");
  cmd("/system backup save name=onboarding-backup");
  cmd("/export file=onboarding-backup");
  cmd(":delay 2s");
  cmd("");

  section("[2] ntp — jam akurat wajib untuk log + TLS");
  cmd(
    '/system ntp client set enabled=yes servers="id.pool.ntp.org,time.cloudflare.com"'
  );
  cmd("");

  section("[3] identity — matches portal URL tenant");
  cmd(`/system identity set name="${input.tenantName}"`);
  cmd("");

  section("[4] lan — bridge .1, dhcp pool .6–.254 (.2–.5 reserved AP)");
  cmd(`/ip address add address=${lan.cidr} interface=bridge`);
  cmd(`/ip pool add name=dhcp-pool ranges=${lan.pool}`);
  cmd(
    "/ip dhcp-server add address-pool=dhcp-pool disabled=no interface=bridge name=dhcp-hotspot"
  );
  cmd(
    `/ip dhcp-server network add address=${lan.subnet} dns-server=${lan.gateway} gateway=${lan.gateway}`
  );
  cmd("");

  section(
    "[5] dns — FWD portal domain (dynamic list) + static baseline + router.lan"
  );
  cmd(`/ip dns set allow-remote-requests=yes servers="${knobs.dnsServers}"`);
  cmd(
    `/ip dns static add address-list=umkm-portal forward-to=${primaryDns} match-subdomain=yes name=${knobs.portalDomain} type=FWD`
  );
  cmd(`/ip dns static add name=router.lan address=${lan.gateway}`);
  for (const ip of knobs.portalBaseline) {
    cmd(
      `/ip firewall address-list add address=${ip} comment="portal baseline static" list=umkm-portal`
    );
  }
  for (const server of [
    ...new Set([
      ...PUBLIC_DOH_SERVERS,
      ...knobs.dnsServers
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean),
    ]),
  ]) {
    cmd(
      `/ip firewall address-list add address=${server} comment="public DNS" list=public_doh_servers`
    );
  }
  if (knobs.dnsMode === "doh") {
    // CA lapis 1 — Mozilla bundle: semua versi RouterOS, menutup rotasi CA
    // yang update list MikroTik belum kejar (contoh nyata: SSL.com Jan 2026).
    // Di-fetch SAAT plain :53 masih aktif (line atas) — bukan butuh DoH.
    cmd(
      '/tool fetch url="https://curl.se/ca/cacert.pem" dst-path=cacert.pem check-certificate=no'
    );
    cmd('/certificate import file-name=cacert.pem passphrase=""');
    // CRL trap: cek CRL butuh resolusi → chicken-and-egg. Matikan.
    cmd("/certificate/settings set crl-use=no crl-download=no");
    // CA lapis 2 — builtin trust anchors (7.19+): overlap coverage.
    raw(
      [
        ":local ver [/system resource get version]",
        ':local p1 [:find $ver "."]',
        ':local p2 [:find $ver "." ($p1 + 1)]',
        ':if ([:type $p2] = "nil") do {:local p2 [:len $ver]}',
        ":if ([:tonum [:pick $ver ($p1 + 1) $p2]] >= 19) do {",
        "  /certificate/settings set builtin-trust-anchors=trusted",
        "}",
        "",
      ].join("\n")
    );
    // Flip DoH TERAKHIR — plain servers tetap terisi sebagai fallback :53.
    cmd(`/ip dns set use-doh-server="${knobs.dohServer}" verify-doh-cert=yes`);
    // Self-heal: bundle re-fetch tiap 30 hari, rotasi CA heal otomatis.
    cmd(
      '/system scheduler add interval=30d name=refresh-ca on-event="/tool fetch url="https://curl.se/ca/cacert.pem" dst-path=cacert.pem check-certificate=no; /certificate import file-name=cacert.pem passphrase="""'
    );
  }
  cmd("");

  section("[6] walled-garden — portal + extra domains + resolver publik");
  cmd(`/ip hotspot walled-garden add dst-host=${knobs.portalDomain}`);
  cmd("/ip hotspot walled-garden add dst-host=*.hieka.id");
  cmd(
    `/ip hotspot walled-garden ip add action=accept comment="portal umkm" disabled=no dst-address-list=umkm-portal`
  );
  cmd(
    `/ip hotspot walled-garden ip add action=accept comment=gateway disabled=no dst-address=${lan.gateway}`
  );
  cmd(
    `/ip hotspot walled-garden ip add action=accept comment="resolver publik utk custom DNS" disabled=no dst-address-list=public_doh_servers`
  );
  cmd("");

  section("[7] nat force-dns — client DNS diarahkan ke router");
  cmd(
    `/ip firewall nat add chain=dstnat comment="force dns udp" dst-port=53 in-interface=bridge protocol=udp action=redirect to-ports=53`
  );
  cmd(
    `/ip firewall nat add chain=dstnat comment="force dns tcp" dst-port=53 in-interface=bridge protocol=tcp action=redirect to-ports=53`
  );
  cmd("");

  section("[8] firewall — captive hardening (subnet AKTIF, bukan legacy)");
  cmd(
    `/ip firewall filter set [find comment="defconf: fasttrack"] src-address=!${lan.subnet} dst-address=!${lan.subnet}`
  );
  cmd(
    `/ip firewall filter add chain=forward action=accept comment="captive: allow portal pre-auth" place-before=[find comment="defconf: accept in ipsec policy"] src-address=${lan.subnet} dst-address-list=umkm-portal`
  );
  cmd(
    `/ip firewall filter add chain=forward action=accept comment="captive: allow public resolvers pre-auth" place-before=[find comment="defconf: accept in ipsec policy"] src-address=${lan.subnet} dst-address-list=public_doh_servers`
  );
  cmd(
    `/ip firewall filter add chain=forward action=drop comment="captive: default-deny unauth" place-before=[find comment="defconf: accept in ipsec policy"] src-address=${lan.subnet} hotspot=!auth`
  );
  cmd("");

  section("[9] hotspot — server + profile + voucher_user");
  cmd(
    `/ip hotspot profile add dns-name="" html-directory=flash/hotspot login-by=cookie,http-chap,http-pap name=hsprof`
  );
  cmd(
    "/ip hotspot add disabled=no interface=bridge name=hotspot1 profile=hsprof"
  );
  if (knobs.rateLimit === "off") {
    cmd("/ip hotspot user profile add name=voucher_user");
  } else {
    cmd(
      `/ip hotspot user profile add name=voucher_user rate-limit="${knobs.rateLimit}"`
    );
  }
  cmd("");

  section("[10] api user — REST via tunnel (kredensial dari env, bukan repo)");
  cmd(
    `/user group add name=apiw policy="read,write,api,rest-api,!local,!telnet,!ssh,!ftp,!reboot,!policy,!test,!winbox,!password,!web,!sniff,!sensitive,!romon"`
  );
  cmd(
    `/user add group=apiw name="${input.apiUser}" password="${input.apiPassword}"`
  );
  cmd("");

  section(
    "[11] tunnel — SSTP client (jalur REST API dari cloud)"
  );
  cmd(
    `/interface sstp-client add comment=${input.tunnelUser} connect-to=${input.tunnelServer} disabled=no name=vpn-remote-sstp-${input.slug} password="${input.tunnelPassword}" user=${input.tunnelUser}`
  );
  cmd(
    "/interface list member add interface=vpn-remote-sstp-" +
      input.slug +
      " list=LAN"
  );
  cmd("");
  // subnet tunnel = yang DIBERIKAN provider saat konek, bukan tebakan
  // kita: tunggu sampai connected (maks ±90 detik), ambil IP antarmuka
  // SSTP, turunkan /24, lalu kunci www (REST) ke subnet itu saja.
  cmd(`:local sstpName "vpn-remote-sstp-${input.slug}"`);
  cmd(":local connected no");
  cmd(":for i from=1 to=45 step=1 do={");
  cmd("  :if ($connected = no) do={");
  cmd(
    '    :local st [/interface sstp-client monitor $sstpName once as-value]'
  );
  cmd('    :if (($st->"status") = "connected") do={ :set connected yes }');
  cmd("    :if ($connected = no) do={ :delay 2s }");
  cmd("  }");
  cmd("}");
  cmd(":if ($connected = no) do={");
  cmd(
    '  :error "tunnel: SSTP gagal konek dalam 90 detik — ABORT (cek kredensial/server provider)"'
  );
  cmd("}");
  cmd(
    ":local taddr [/ip address get [/ip address find interface=$sstpName] address]"
  );
  cmd(':local ip [:pick $taddr 0 [:find $taddr "/"]]');
  cmd(':local p1 [:find $ip "."]');
  cmd(':local p2 [:find $ip "." ($p1 + 1)]');
  cmd(':local p3 [:find $ip "." ($p2 + 1)]');
  cmd(':local subnet ([:pick $ip 0 $p3] . ".0/24")');
  cmd("/ip service set www address=$subnet");
  cmd(
    ':log info ("onboarding: REST API dibatasi ke subnet tunnel " . $subnet)'
  );
  cmd("");

  if (knobs.romon) {
    section("[12] romon — remote management via hAP path");
    cmd("/tool romon set enabled=yes");
    cmd("");
  }

  // section [13] — the portal bundle itself: immutable template files from
  // /portal-file/* (size-verified after each fetch — the version path is
  // content-hashed, so the sizes are exact) + the two per-tenant branding
  // files from /portal-data/:code/* (existence-checked only — their size
  // legitimately varies). After this section the hotspot is fully dressed.
  section(
    `[13] portal — fetch bundle template ${manifest.templateId} v${manifest.version} + branding`
  );
  const filePrefix = `portal-file/${manifest.templateId}/${manifest.version}`;
  for (const file of manifest.files) {
    const url = `${input.baseUrl}/${filePrefix}/${file.path}`;
    const dst = `flash/hotspot/${file.path}`;
    cmd(
      `:do {/tool fetch url="${url}" dst-path="${dst}" mode=https} on-error={:log error "onboarding: fetch gagal ${file.path}"}`
    );
    cmd(
      `:if ([:len [/file find name="${dst}"]] = 0) do {:log error "onboarding: file hilang ${file.path}"}`
    );
    cmd(
      `:if ([/file get [find name="${dst}"] size] != ${file.size}) do {:log error "onboarding: ukuran salah ${file.path}"}`
    );
  }
  for (const dynamic of ["config.json", "branding.css"]) {
    const url = `${input.baseUrl}/portal-data/${input.code}/${dynamic}`;
    const dst = `flash/hotspot/${dynamic}`;
    cmd(
      `:do {/tool fetch url="${url}" dst-path="${dst}" mode=https} on-error={:log error "onboarding: fetch gagal ${dynamic}"}`
    );
    cmd(
      `:if ([:len [/file find name="${dst}"]] = 0) do {:log error "onboarding: file hilang ${dynamic}"}`
    );
  }
  cmd("");

  return `${lines.join("\n")}\n`;
};
