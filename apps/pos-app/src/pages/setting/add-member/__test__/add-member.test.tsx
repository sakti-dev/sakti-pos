import { render, screen, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockNavigate = vi.fn();
vi.mock("@solidjs/router", () => ({
  A: (props: { children: JSX.Element; href: string }) => (
    <a href={props.href}>{props.children}</a>
  ),
  useNavigate: () => mockNavigate,
}));

const mockIsCloudAuthenticated = vi.fn();
const mockCreateStaff = vi.fn();
vi.mock("~/lib/auth/cloud", () => ({
  createStaff: (...args: unknown[]) => mockCreateStaff(...args),
  inviteTeamMember: vi.fn(),
  isCloudAuthenticated: () => mockIsCloudAuthenticated(),
}));

vi.mock("~/lib/api/eden", () => ({
  isElevated: () => false,
  setElevatedToken: (token: string) => mockSetElevatedToken(token),
}));

const mockSetElevatedToken = vi.fn();

vi.mock("~/lib/auth/session", () => ({
  currentMerchantId: () => "m-1",
  currentUserRole: () => "owner",
}));

vi.mock("~/lib/share", () => ({
  shareHandover: vi.fn(),
}));

vi.mock("solid-sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

// The real dialog drives a numpad; the page's contract is just "calls
// onElevated with a token" — stub it to isolate that wiring.
vi.mock("~/components/owner-pin-dialog", () => ({
  OwnerPinDialog: (props: {
    onElevated: (token: string) => void;
    open: boolean;
  }) => (
    <Show when={props.open}>
      <button onClick={() => props.onElevated("elev-token")} type="button">
        SIMULASI-ELEVASI
      </button>
    </Show>
  ),
}));

import type { JSX } from "solid-js";
import { Show } from "solid-js";
import AddMemberPage from "../../add-member";

describe("add member elevation gate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsCloudAuthenticated.mockReset();
    mockIsCloudAuthenticated.mockResolvedValue(false);
    mockCreateStaff.mockReset();
  });

  it("asks for the owner PIN instead of bouncing back on a device-token tablet", async () => {
    render(() => <AddMemberPage />);

    await waitFor(() => {
      expect(screen.getByText("SIMULASI-ELEVASI")).toBeTruthy();
    });
    // The old behavior bounced straight back to the teams page.
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(screen.queryByText("Tambah")).toBeNull();
  });

  it("proceeds to the form after PIN elevation", async () => {
    render(() => <AddMemberPage />);

    await waitFor(() => {
      expect(screen.getByText("SIMULASI-ELEVASI")).toBeTruthy();
    });
    screen.getByText("SIMULASI-ELEVASI").click();

    await waitFor(() => {
      expect(screen.getByPlaceholderText("Sinta Rahmawati")).toBeTruthy();
    });
    expect(mockSetElevatedToken).toHaveBeenCalledWith("elev-token");
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
