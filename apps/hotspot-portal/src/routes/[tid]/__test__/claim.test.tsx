import { fireEvent, render } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.fn();

vi.mock("@solidjs/router", () => ({
  useNavigate: () => navigate,
}));

vi.mock("../../lib/api", async (importOriginal) => {
  const actual = await importOriginal<object>();
  return {
    ...actual,
    postSplit: vi.fn(async () => ({
      accounts: [{ duration: 180, password: "abcd1234", username: "uabcdef12" }],
      alreadyClaimed: true,
      clientMs: 120,
      ok: true,
      routerHost: "192.168.1.1",
    })),
  };
});

vi.mock("qrcode", () => ({
  default: {
    toDataURL: () => Promise.resolve("data:image/png;base64,stub"),
  },
}));

const ClaimPage = (await import("../claim")).default;

const claimUrl = () => {
  const payload = {
    dur: 180,
    exp: Math.floor(Date.now() / 1000) + 3600,
    max_s: 3,
    nonce: "tst1",
    tid: "warmindo-titik-temu",
    tx: "TX-CLAIM-TEST",
  };
  const p = btoa(JSON.stringify(payload))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/u, "");
  return `/warmindo-titik-temu/claim?p=${p}&sig=deadbeef`;
};

const renderClaim = () => {
  window.history.replaceState(null, "", claimUrl());
  return render(() => (
    <ClaimPage
      location={{ pathname: claimUrl(), search: window.location.search }}
      params={{ tid: "warmindo-titik-temu" }}
    />
  ));
};

describe("claim page", () => {
  beforeEach(() => {
    localStorage.clear();
    navigate.mockClear();
  });

  it("moves to the credential sheet after a successful claim", async () => {
    const { getByText, findByText } = renderClaim();
    fireEvent.click(getByText("Buat 1 akun WiFi"));
    expect(await findByText("WiFi siap")).toBeTruthy();
    expect(getByText("uabcdef12")).toBeTruthy();
  });

  it("shows a reuse notice and saves history on an already_claimed re-claim", async () => {
    const { getByText, findByText } = renderClaim();
    fireEvent.click(getByText("Buat 1 akun WiFi"));
    expect(await findByText("WiFi siap")).toBeTruthy();
    expect(
      getByText(/sudah pernah dipakai/)
    ).toBeTruthy();
    const history = JSON.parse(
      localStorage.getItem("umkm-voucher-history") ?? "[]"
    ) as { tx: string }[];
    expect(history.map((row) => row.tx)).toContain("TX-CLAIM-TEST");
  });
});
