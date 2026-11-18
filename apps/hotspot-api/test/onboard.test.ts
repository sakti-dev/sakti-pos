import { describe, expect, it } from "vitest";

import {
  type OnboardingKnobs,
  renderOnboardingRsc,
} from "../src/routes/onboard";

const VERSION_HINT = /version/i;

const baseKnobs: OnboardingKnobs = {
  apiPassword: "secret-api-pass",
  apiUser: "hotspot-api",
  dnsMode: "isp",
  extraDomains: ["warung.ac.id"],
  lanSubnet: "192.168.1.0/24",
  portalDomain: "hotspot.hieka.id",
  portalBaseline: ["104.21.55.224", "172.67.173.200"],
  portalScriptUrl:
    "https://hotspot.hieka.id/script/abc123def456abc123def456abc123de",
  rateLimit: "6M/20M 40M/90M 3M/6M 32/32 8 2M/4M",
  romon: true,
  tenantName: "Warmindo Titik Temu",
  tunnelSubnet: "10.2.18.0/24",
};

describe("labelled sections (design §6 mandatory core, in order)", () => {
  const rsc = renderOnboardingRsc(baseKnobs);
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
    "# [11] romon",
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
  const rsc = renderOnboardingRsc(baseKnobs);
  it("ping guard meng-abort tanpa internet", () => {
    expect(rsc).toContain(":ping 1.1.1.1 count=3");
    expect(rsc).toContain(":error");
  });
  it("backup export sebelum perubahan apa pun", () => {
    expect(rsc).toContain("/export");
    expect(rsc).toContain("/system backup save");
  });
  it("RouterOS versi < 7 di-abort", () => {
    expect(rsc).toContain(":error");
    expect(rsc).toMatch(VERSION_HINT);
  });
});

describe("knob: tenantName → identity + wordmark", () => {
  it("identity diset ke nama tenant", () => {
    const rsc = renderOnboardingRsc(baseKnobs);
    expect(rsc).toContain('/system identity set name="Warmindo Titik Temu"');
  });
});

describe("knob: lanSubnet → gateway + pool + dns + rules konsisten", () => {
  const rsc = renderOnboardingRsc(baseKnobs);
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
    const other = renderOnboardingRsc({
      ...baseKnobs,
      lanSubnet: "192.168.42.0/24",
    });
    expect(other).toContain("add address=192.168.42.1/24");
    expect(other).toContain("ranges=192.168.42.6-192.168.42.254");
    expect(other).toContain("src-address=192.168.42.0/24");
    expect(other).not.toContain("192.168.1.0/24");
  });
});

describe("knob: dnsMode", () => {
  it("isp → dns plain, tanpa doh", () => {
    const rsc = renderOnboardingRsc(baseKnobs);
    expect(rsc).toContain("/ip dns set");
    expect(rsc).not.toContain("use-doh-server");
  });
  it("doh → use-doh-server cloudflare + verify-doh-cert=no", () => {
    const rsc = renderOnboardingRsc({ ...baseKnobs, dnsMode: "doh" });
    expect(rsc).toContain("use-doh-server");
    expect(rsc).toContain("verify-doh-cert=no");
  });
});

describe("knob: rateLimit", () => {
  it("custom string masuk ke voucher_user profile", () => {
    const rsc = renderOnboardingRsc(baseKnobs);
    expect(rsc).toContain('rate-limit="6M/20M 40M/90M 3M/6M 32/32 8 2M/4M"');
    expect(rsc).toContain("voucher_user");
  });
  it("off → profil tanpa rate-limit", () => {
    const rsc = renderOnboardingRsc({ ...baseKnobs, rateLimit: "off" });
    expect(rsc).not.toContain("rate-limit=");
    expect(rsc).toContain("voucher_user");
  });
});

describe("knob: extraDomains → walled garden + dns fwd", () => {
  it("domain tambahan diteruskan ke dns static FWD + walled-garden", () => {
    const rsc = renderOnboardingRsc(baseKnobs);
    expect(rsc).toContain("warung.ac.id");
  });
  it("kosong → tidak ada baris domain ekstra", () => {
    const rsc = renderOnboardingRsc({ ...baseKnobs, extraDomains: [] });
    expect(rsc).not.toContain("warung.ac.id");
  });
});

describe("knob: apiUser/apiPassword + tunnel", () => {
  it("user api dibuat dengan group api-only", () => {
    const rsc = renderOnboardingRsc(baseKnobs);
    expect(rsc).toContain('"hotspot-api"');
    expect(rsc).toContain("secret-api-pass");
    expect(rsc).toContain("rest-api");
  });
  it("www dibatasi ke subnet tunnel", () => {
    const rsc = renderOnboardingRsc(baseKnobs);
    expect(rsc).toContain("/ip service set www address=10.2.18.0/24");
  });
});

describe("knob: romon", () => {
  it("on → romon enabled", () => {
    expect(renderOnboardingRsc(baseKnobs)).toContain("romon set enabled=yes");
  });
  it("off → tidak ada romon set", () => {
    const rsc = renderOnboardingRsc({ ...baseKnobs, romon: false });
    expect(rsc).not.toContain("romon set");
  });
});

describe("keamanan + determinisme", () => {
  it("deterministik (render ulang = identik)", () => {
    expect(renderOnboardingRsc(baseKnobs)).toBe(renderOnboardingRsc(baseKnobs));
  });
  it("apiPassword tidak muncul di luar section [10]", () => {
    const rsc = renderOnboardingRsc(baseKnobs);
    const section10 = rsc.slice(rsc.indexOf("# [10]"));
    const before = rsc.slice(0, rsc.indexOf("# [10]"));
    expect(section10).toContain("secret-api-pass");
    expect(before).not.toContain("secret-api-pass");
  });
});

describe("knob: portalScriptUrl → section [12] bootstrap portal", () => {
  const rsc = renderOnboardingRsc(baseKnobs);
  it("script fetch + import bundle portal otomatis — tanpa perintah manual", () => {
    expect(rsc).toContain(`/tool fetch url="${baseKnobs.portalScriptUrl}"`);
    expect(rsc).toContain('dst-path="portal-update.rsc"');
    expect(rsc).toContain("/import file-name=portal-update.rsc");
    expect(rsc).not.toContain("jalankan setelah ini");
  });
  it("fetch gagal → abort dengan pesan jelas (portal = wajib)", () => {
    expect(rsc).toContain("portal-update");
    expect(rsc).toContain("on-error=");
  });
});
