import { describe, expect, it } from "vitest";

import type { OnboardingKnobs } from "../src/routes/onboard";
import { renderOnboardingRsc } from "../src/routes/onboard";

const VERSION_HINT = /version/i;

const KNOBS: OnboardingKnobs = {
  dnsMode: "isp",
  dnsServers: "1.1.1.1,8.8.8.8",
  dohServer: "https://cloudflare-dns.com/dns-query",
  lanSubnet: "192.168.1.0/24",
  portalBaseline: ["104.21.55.224", "172.67.173.200"],
  portalDomain: "hotspot.hieka.id",
  rateLimit: "6M/20M 40M/90M 3M/6M 32/32 8 2M/4M",
  romon: true,
};

const CODE = "abc123def456abc123def456abc123de";
const BASE_URL = "https://hotspot.hieka.id";
const SLUG = "warmindo-titik-temu";
const TEMPLATE = "studio";
const VERSION = "0123456789ab";

const MANIFEST = {
  files: [
    { contentType: "text/html", path: "login.html", size: 1024 },
    { contentType: "text/css", path: "css/theme.css", size: 2048 },
    { contentType: "text/html", path: "status.html", size: 4096 },
  ],
  templateId: TEMPLATE,
  version: VERSION,
};

const render = (over: {
  knobs?: Partial<OnboardingKnobs>;
  tunnel?: Partial<{ tunnelServer: string; tunnelUser: string; tunnelPassword: string }>;
} = {}): string =>
  renderOnboardingRsc({
    apiPassword: "secret-api-pass",
    apiUser: "hotspot-api",
    baseUrl: BASE_URL,
    code: CODE,
    knobs: { ...KNOBS, ...(over.knobs ?? {}) },
    manifest: MANIFEST,
    slug: SLUG,
    tenantName: "Warmindo Titik Temu",
    tunnelPassword: "secret-tunnel-pass",
    tunnelServer: "sstp.provider.example",
    tunnelUser: "warmindotitiktemu",
    ...(over.tunnel ?? {}),
  });

describe("labelled sections (design §6 mandatory core, in order)", () => {
  const rsc = render();
  const labels = [
    "# [0] pre-flight",
    "# [1] backup",
    "# [2] ntp",
    "# [3] identity",
    "# [4] lan",
    "# [5] dns",
    "# [6] walled-garden",
    "# [7] nat force-dns",
    "# [8] firewall",
    "# [9] hotspot",
    "# [10] api user",
    "# [11] tunnel",
    "# [12] romon",
    "# [13] portal",
  ];
  it("semua section wajib ada dan berurutan", () => {
    let last = -1;
    for (const label of labels) {
      const at = rsc.indexOf(label);
      expect(at, `missing ${label}`).toBeGreaterThan(last);
      last = at;
    }
  });
});

describe("pre-flight + backup", () => {
  const rsc = render();
  it("ping guard meng-abort tanpa internet", () => {
    expect(rsc).toContain(":ping 1.1.1.1 count=3");
    expect(rsc).toContain(":error");
  });
  it("backup export sebelum perubahan apa pun", () => {
    expect(rsc).toContain("/export file=onboarding-backup");
    expect(rsc).toContain("/system backup save name=onboarding-backup");
  });
  it("RouterOS versi < 7 di-abort", () => {
    expect(rsc).toContain(":error");
    expect(rsc).toMatch(VERSION_HINT);
  });
});

describe("knob: tenantName → identity", () => {
  it("identity diset ke nama tenant", () => {
    expect(render()).toContain(
      '/system identity set name="Warmindo Titik Temu"'
    );
  });
});

describe("knob: lanSubnet → gateway + pool + dns + rules konsisten", () => {
  const rsc = render();
  it("gateway = .1 dari subnet", () => {
    expect(rsc).toContain("add address=192.168.1.1/24");
  });
  it("dhcp pool = .6–.254", () => {
    expect(rsc).toContain("ranges=192.168.1.6-192.168.1.254");
  });
  it("captive rules pakai subnet AKTIF (bukan 10.x legacy)", () => {
    expect(rsc).toContain("src-address=192.168.1.0/24");
    expect(rsc).toContain("src-address=!192.168.1.0/24");
    expect(rsc).not.toContain("192.168.10.0/24");
  });
  it("subnet lain → semua nilai ikut berubah", () => {
    const other = render({ knobs: { ...KNOBS, lanSubnet: "192.168.42.0/24" } });
    expect(other).toContain("add address=192.168.42.1/24");
    expect(other).toContain("ranges=192.168.42.6-192.168.42.254");
    expect(other).toContain("src-address=192.168.42.0/24");
    expect(other).not.toContain("192.168.1.0/24");
  });
});

describe("knob: dnsMode", () => {
  it("isp → dns plain, tanpa doh", () => {
    const rsc = render();
    expect(rsc).toContain("/ip dns set");
    expect(rsc).not.toContain("use-doh-server");
  });
  it("doh → bootstrap bundle + verify-doh-cert=yes + fallback plain", () => {
    const rsc = render({ knobs: { ...KNOBS, dnsMode: "doh" } });
    // plain :53 dulu (fallback), CA bootstrap pakai plain, DoH flip terakhir
    expect(rsc.indexOf("/ip dns set")).toBeGreaterThan(-1);
    expect(rsc.indexOf("use-doh-server")).toBeGreaterThan(
      rsc.indexOf("/ip dns set")
    );
    expect(rsc).toContain(
      'fetch url="https://curl.se/ca/cacert.pem" dst-path=cacert.pem check-certificate=no'
    );
    expect(rsc).toContain("/certificate import file-name=cacert.pem");
    expect(rsc).toContain("crl-use=no crl-download=no");
    expect(rsc).toContain("builtin-trust-anchors=trusted");
    expect(rsc).toContain("verify-doh-cert=yes");
    expect(rsc).toContain("name=refresh-ca");
    expect(rsc).toContain("interval=30d");
  });
  it("doh → endpoint DoH configurable via dohServer", () => {
    const rsc = render({
      knobs: {
        ...KNOBS,
        dnsMode: "doh",
        dohServer: "https://dns.google/resolve",
      },
    });
    expect(rsc).toContain('use-doh-server="https://dns.google/resolve"');
    expect(rsc).not.toContain('use-doh-server="https://cloudflare-dns.com');
  });
  it("doh → builtin anchors di-gate versi >= 7.19", () => {
    const rsc = render({ knobs: { ...KNOBS, dnsMode: "doh" } });
    expect(rsc).toContain('[:find $ver "."]');
    expect(rsc).toContain("] >= 19) do {");
  });
});

describe("knob: dnsServers (non-doh upstream configurable)", () => {
  it("custom resolver masuk ke /ip dns set servers", () => {
    const rsc = render({
      knobs: { ...KNOBS, dnsServers: "9.9.9.9,149.112.112.112" },
    });
    expect(rsc).toContain('servers="9.9.9.9,149.112.112.112"');
  });
  it("FWD forward-to ikut resolver utama (jawaban konsisten dgn resolver)", () => {
    const rsc = render({ knobs: { ...KNOBS, dnsServers: "9.9.9.9,8.8.8.8" } });
    expect(rsc).toContain(
      `forward-to=9.9.9.9 match-subdomain=yes name=${KNOBS.portalDomain}`
    );
    expect(rsc).toContain("forward-to=9.9.9.9");
    expect(rsc).not.toContain("forward-to=1.1.1.1");
  });
  it("custom resolver masuk address-list publik (custom DNS client pre-auth)", () => {
    const rsc = render({ knobs: { ...KNOBS, dnsServers: "9.9.9.9,8.8.8.8" } });
    expect(rsc).toContain('address=9.9.9.9 comment="public DNS"');
  });
});

describe("knob: rateLimit", () => {
  it("custom string masuk ke voucher_user profile", () => {
    const rsc = render();
    expect(rsc).toContain('rate-limit="6M/20M 40M/90M 3M/6M 32/32 8 2M/4M"');
    expect(rsc).toContain("voucher_user");
  });
  it("off → profil tanpa rate-limit", () => {
    const rsc = render({ knobs: { ...KNOBS, rateLimit: "off" } });
    expect(rsc).not.toContain("rate-limit=");
    expect(rsc).toContain("voucher_user");
  });
});

describe("section [11] tunnel — SSTP client (provider-agnostic)", () => {
  const rsc = render();
  it("sstp-client dibuat dgn server, user, password, nama unik per slug", () => {
    expect(rsc).toContain(
      `/interface sstp-client add comment=warmindotitiktemu connect-to=sstp.provider.example disabled=no name=vpn-remote-sstp-${SLUG} password="secret-tunnel-pass" user=warmindotitiktemu`
    );
  });
  it("interface SSTP masuk list LAN", () => {
    expect(rsc).toContain(
      `/interface list member add interface=vpn-remote-sstp-${SLUG} list=LAN`
    );
  });
  it("tunnelPassword hanya muncul di section [11]", () => {
    const section11 = rsc.slice(rsc.indexOf("# [11]"));
    const before = rsc.slice(0, rsc.indexOf("# [11]"));
    expect(section11).toContain("secret-tunnel-pass");
    expect(before).not.toContain("secret-tunnel-pass");
  });
  it.each([
    [{ tunnelServer: "" }],
    [{ tunnelUser: "  " }],
    [{ tunnelPassword: "" }],
  ])("kredensial kosong %j → gagal keras, .rsc tidak dibuat", (tunnel) => {
    expect(() => render({ tunnel })).toThrow(/VPN SSTP wajib/);
  });
});

describe("knob: apiUser/apiPassword + tunnel subnet", () => {
  it("user api dibuat dengan group api-only", () => {
    const rsc = render();
    expect(rsc).toContain('"hotspot-api"');
    expect(rsc).toContain("secret-api-pass");
    expect(rsc).toContain("rest-api");
  });
  it("subnet tunnel di-derive: tunggu konek → baca IP → /24 → kunci www", () => {
    const rsc = render();
    // poll status maks 45×2s
    expect(rsc).toContain(":for i from=1 to=45 step=1 do={");
    expect(rsc).toContain(
      ':if (($st->"status") = "connected") do={ :set connected yes }'
    );
    // gagal konek = ABORT (import berhenti)
    expect(rsc).toContain(
      ':error "tunnel: SSTP gagal konek dalam 90 detik — ABORT (cek kredensial/server provider)"'
    );
    // subnet dari IP antarmuka (10.2.18.252/32 → 10.2.18.0/24)
    expect(rsc).toContain(
      ':local subnet ([:pick $ip 0 $p3] . ".0/24")'
    );
    expect(rsc).toContain("/ip service set www address=$subnet");
    // derive + restrict terjadi SETELAH blok tunggu-konek
    expect(rsc.indexOf("/ip service set www")).toBeGreaterThan(
      rsc.indexOf(':error "tunnel: SSTP gagal konek')
    );
  });
  it("gak ada subnet tunnel yang di-hardcode", () => {
    expect(render()).not.toContain("10.2.18.0/24");
  });
});

describe("knob: romon", () => {
  it("on → romon enabled", () => {
    expect(render()).toContain("romon set enabled=yes");
  });
  it("off → tidak ada romon set", () => {
    const rsc = render({ knobs: { ...KNOBS, romon: false } });
    expect(rsc).not.toContain("romon set");
  });
});

describe("keamanan + determinisme", () => {
  it("deterministik (render ulang = identik)", () => {
    expect(render()).toBe(render());
  });
  it("apiPassword hanya muncul di section [10]", () => {
    const rsc = render();
    const section10 = rsc.slice(rsc.indexOf("# [10]"));
    const before = rsc.slice(0, rsc.indexOf("# [10]"));
    expect(section10).toContain("secret-api-pass");
    expect(before).not.toContain("secret-api-pass");
  });
});

describe("section [13] portal — fetch dari manifest + branding per-tenant", () => {
  const rsc = render();
  it("fetch per file manifest dari /portal-file (immutable) + on-error", () => {
    for (const file of MANIFEST.files) {
      expect(rsc).toContain(
        `${BASE_URL}/portal-file/${TEMPLATE}/${VERSION}/${file.path}`
      );
      expect(rsc).toContain(`flash/hotspot/${file.path}`);
      expect(rsc).toContain(String(file.size));
    }
    expect(rsc).toContain("on-error=");
  });
  it("fetch branding per-tenant dari /portal-data/:code", () => {
    expect(rsc).toContain(`${BASE_URL}/portal-data/${CODE}/config.json`);
    expect(rsc).toContain(`${BASE_URL}/portal-data/${CODE}/branding.css`);
  });
});
