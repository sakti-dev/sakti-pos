import { render } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock(import("@solidjs/router"), async (importOriginal) => {
  const actual = await importOriginal<object>();
  return {
    ...actual,
    useLocation: () => ({ pathname: "/warmindo-titik-temu", search: "" }),
    useParams: () => ({ tid: "warmindo-titik-temu" }),
  };
});

const landingModule = await import("../index");
const Landing = landingModule.default;

const historyEntry = {
  accounts: [{ duration: 180, password: "abcd1234", username: "uabcdef12" }],
  expiresAt: Date.now() + 60 * 60 * 1000,
  p: "payload-token",
  routerHost: "192.168.1.1",
  savedAt: Date.now(),
  sig: "signature-token",
  tid: "warmindo-titik-temu",
  tx: "TX-TEST-1",
};

/** resolves a minimal tenant config so the landing mounts immediately */
const stubFetch = () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      const response: Partial<Response> = {
        json: () =>
          Promise.resolve({
            name: "Warmindo Titik Temu",
            routerHost: "192.168.1.1",
          }),
        ok: true,
      };
      return Promise.resolve(response as Response);
    })
  );
};

describe("landing", () => {
  beforeEach(() => {
    stubFetch();
    localStorage.clear();
  });

  afterEach(() => {
    // suite runs with isolate:false — an unstubbed fetch would leak into later files
    vi.unstubAllGlobals();
  });

  it("renders the scan section when no vouchers were claimed", async () => {
    const { findByText } = render(() => (
      <Landing
        location={{ pathname: "/warmindo-titik-temu", search: "" }}
        params={{ tid: "warmindo-titik-temu" }}
      />
    ));
    await expect(findByText("Scan struk, buka WiFi")).resolves.toBeTruthy();
  });

  it("lists claimed vouchers with a one-tap re-login", async () => {
    localStorage.setItem(
      "umkm-voucher-history",
      JSON.stringify([historyEntry])
    );
    const { findByText, getByText } = render(() => (
      <Landing
        location={{ pathname: "/warmindo-titik-temu", search: "" }}
        params={{ tid: "warmindo-titik-temu" }}
      />
    ));
    await expect(findByText("Voucher saya")).resolves.toBeTruthy();
    expect(getByText("TX-TEST-1")).toBeTruthy();
    expect(getByText("Login lagi")).toBeTruthy();
  });
});
