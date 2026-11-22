import { eden } from "~/lib/api/eden";
import { createLogger } from "~/lib/utils";
import { AuthStorage } from "./storage";

const cloudAuthLogger = createLogger({
  domain: "AUTH",
  module: "auth",
  scope: "cloud",
});

interface ApiUser {
  email: string;
  id: string;
  name: string;
}

interface Merchant {
  createdAt: string;
  id: string;
  name: string;
  updatedAt: string;
}

interface SessionMerchant {
  merchantId: string;
  name: string;
  role: string;
}

interface Outlet {
  address: string | null;
  id: string;
  isActive: boolean;
  merchantId: string;
  name: string;
  receiptAddress: string | null;
  receiptName: string | null;
  timezone: string;
}

interface Register {
  id: string;
  isActive: boolean;
  name: string;
  outletId: string;
  shortId: string;
}

interface DeviceRegistrationResult {
  deviceToken: string;
  outlet: {
    id: string;
    merchantId: string;
    name: string;
    timezone: string;
  };
  register: Register;
}

interface CurrentCloudStaff {
  claimed: boolean;
  reason?: "no-staff" | "ambiguous-owner" | "not-allowed";
  staff: {
    id: string;
    isActive: boolean;
    merchantId: string;
    name: string;
    outletId: string | null;
    role: "cashier" | "manager" | "owner";
  } | null;
}

class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function logRequest(method: string, path: string): Promise<void> {
  const token = await AuthStorage.getToken();
  cloudAuthLogger.info("request", {
    hasToken: !!token,
    method,
    path,
  });
}

function extractErrorMessage(error: unknown): {
  message: string;
  status: number;
} {
  const value =
    typeof error === "object" && error !== null && "value" in error
      ? (error as { value: unknown }).value
      : error;
  if (typeof value === "object" && value !== null) {
    const body = value as Record<string, unknown>;
    // RFC 9457 problem+json (Elysia 2) and legacy { error: string } shapes
    let message = JSON.stringify(body);
    if (typeof body.error === "string") {
      message = body.error;
    }
    if (typeof body.title === "string") {
      message = body.title;
    }
    if (typeof body.detail === "string") {
      message = body.detail;
    }
    const status = typeof body.status === "number" ? body.status : 0;
    return { message, status };
  }
  return { message: String(value), status: 0 };
}

function throwIfError<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) {
    const { message, status } = extractErrorMessage(result.error);
    throw new ApiError(message, status);
  }
  if (result.data == null) {
    throw new Error("Unexpected null response from API");
  }
  return result.data;
}

export async function register(
  email: string,
  password: string,
  name: string
): Promise<{ user: ApiUser }> {
  await logRequest("POST", "api/auth/register");
  const result = throwIfError(
    await eden.api.v1.auth.register.post({ email, name, password })
  );
  if (!result.user) {
    throw new Error("Register response returned no user");
  }
  if (result.sessionToken) {
    await AuthStorage.saveToken(result.sessionToken);
  }
  return { user: result.user };
}

export async function login(
  email: string,
  password: string
): Promise<{ user: ApiUser }> {
  await logRequest("POST", "api/auth/login");
  const result = throwIfError(
    await eden.api.v1.auth.login.post({ email, password })
  );
  if (!result.user) {
    throw new Error("Login response returned no user");
  }
  if (result.sessionToken) {
    await AuthStorage.saveToken(result.sessionToken);
  }
  return { user: result.user };
}

export async function getSession(): Promise<{
  merchants: SessionMerchant[];
  user: ApiUser | null;
}> {
  const result = throwIfError(await eden.api.v1.auth.session.post());
  return {
    merchants: result.merchants,
    user: result.hasUser && result.user ? result.user : null,
  };
}

export async function logout(): Promise<void> {
  throwIfError(await eden.api.v1.auth.logout.post());
  await AuthStorage.clearToken();
}

export async function exchangeGoogleIdToken(
  idToken: string
): Promise<{ sessionToken: string; user: ApiUser }> {
  const result = throwIfError(
    await eden.api.v1.auth.google.native.post({ idToken })
  );
  return result as { sessionToken: string; user: ApiUser };
}

export async function getMerchants(): Promise<SessionMerchant[]> {
  const result = throwIfError(await eden.api.v1.merchants.list.post());
  return result.merchants;
}

export async function createMerchant(name: string): Promise<Merchant> {
  const result = throwIfError(
    await eden.api.v1.merchants.create.post({ name })
  );
  if (!result.merchant) {
    throw new Error("Merchant creation returned no merchant");
  }
  return result.merchant;
}

export async function getOutlets(merchantId: string): Promise<Outlet[]> {
  const result = throwIfError(
    await eden.api.v1.outlets.list.post({ merchantId })
  );
  return result.outlets;
}

export async function createOutlet(
  merchantId: string,
  name: string,
  address?: string,
  timezone = "Asia/Jakarta"
): Promise<Outlet & { register?: Register }> {
  const result = throwIfError(
    await eden.api.v1.outlets.create.post({
      address: address ?? "",
      merchantId,
      name,
      timezone,
    })
  );
  if (!result.outlet) {
    throw new Error("Outlet creation returned no outlet");
  }

  return {
    address: result.outlet.address,
    id: result.outlet.id,
    isActive: result.outlet.isActive,
    merchantId: result.outlet.merchantId,
    name: result.outlet.name,
    receiptAddress: result.outlet.receiptAddress,
    receiptName: result.outlet.receiptName,
    timezone: result.outlet.timezone,
    register: result.register
      ? {
          id: result.register.id,
          isActive: result.register.isActive,
          name: result.register.name,
          outletId: result.register.outletId,
          shortId: result.register.shortId,
        }
      : undefined,
  };
}

export async function getRegisters(outletId: string): Promise<Register[]> {
  await logRequest("POST", "api/registers/list");
  const result = throwIfError(
    await eden.api.v1.registers.list.post({ outletId })
  );
  return result.registers;
}

/** Defensive: older outlets should already have one, created at outlet creation. */
export async function createRegister(outletId: string): Promise<Register> {
  const result = throwIfError(
    await eden.api.v1.registers.create.post({ outletId, name: "Register 1" })
  );
  const data = result as { register?: Register } | null;
  if (!data?.register) {
    throw new Error("Register creation returned no register");
  }
  return data.register;
}

export async function registerDevice(
  outletId: string,
  registerId: string
): Promise<DeviceRegistrationResult> {
  const result = throwIfError(
    await eden.api.v1.devices.register.post({ outletId, registerId })
  );
  const data = result as Partial<DeviceRegistrationResult> | null;
  if (!(data?.deviceToken && data.outlet && data.register)) {
    throw new Error("Device registration returned incomplete data");
  }
  return {
    deviceToken: data.deviceToken,
    outlet: data.outlet,
    register: data.register,
  };
}

export interface DeviceJoinResult {
  deviceToken: string;
  /** False while the staff row has no PIN — the join page asks them to set one. */
  hasPin: boolean;
  merchantId: string;
  merchantName: string;
  outletId: string | null;
  staffId: string;
  staffName: string;
  staffRole: string;
}

export async function joinDevice(code: string): Promise<DeviceJoinResult> {
  const result = throwIfError(
    await eden.api.v1.devices.join.post({ code: code.toUpperCase() })
  );
  const data = result as Partial<DeviceJoinResult> | null;
  if (!(data?.deviceToken && data.staffId && data.merchantId)) {
    throw new Error("Device join returned incomplete data");
  }
  return {
    deviceToken: data.deviceToken,
    merchantId: data.merchantId,
    merchantName: data.merchantName ?? "",
    staffId: data.staffId,
    staffName: data.staffName ?? "",
    staffRole: data.staffRole ?? "cashier",
    outletId: data.outletId ?? null,
    hasPin: data.hasPin === true,
  };
}

/**
 * PIN elevation: the owner PIN is verified server-side against owner staff
 * rows; a match mints a short-lived cloud session for team-management calls.
 * Sent with the device token (the caller holds no cloud session).
 */
export async function elevateWithPin(
  merchantId: string,
  pin: string
): Promise<string> {
  const result = throwIfError(
    await eden.api.v1.staff.elevate.post({ merchantId, pin })
  );
  const data = result as Partial<{ sessionToken: string }> | null;
  if (!data?.sessionToken) {
    throw new Error("Elevation returned no session");
  }
  return data.sessionToken;
}

/**
 * Initial PIN set for a freshly joined device: the single-use invite code is
 * the authority, so there is no current PIN to send. The server refuses rows
 * that already have a PIN — later changes go through owner reset or local
 * self-change.
 */
export async function updateOwnDevicePin(newPin: string): Promise<void> {
  const result = throwIfError(
    await eden.api.v1.devices["update-own-pin"].post({ newPin })
  );
  const data = result as { ok?: boolean } | null;
  if (!data?.ok) {
    throw new Error("PIN update failed");
  }
}

export async function createStaff(params: {
  merchantId: string;
  outletId?: string;
  name: string;
  pin?: string;
  role?: "cashier" | "manager" | "owner";
}): Promise<{ staff: { id: string; name: string; role: string } | null }> {
  // outletId must be omitted (not empty-stringed) when absent: the server
  // stores it verbatim, and "" violates the outlets foreign key.
  const payload: {
    merchantId: string;
    name: string;
    pin?: string;
    role: "cashier" | "manager" | "owner";
    outletId?: string;
  } = {
    merchantId: params.merchantId,
    name: params.name,
    role: params.role ?? "cashier",
  };
  if (params.pin !== undefined) {
    payload.pin = params.pin;
  }
  if (params.outletId) {
    payload.outletId = params.outletId;
  }
  const result = throwIfError(await eden.api.v1.staff.create.post(payload));
  return {
    staff: result.staff
      ? {
          id: result.staff.id,
          name: result.staff.name,
          role: result.staff.role,
        }
      : null,
  };
}

export interface TeamMember {
  createdAt: string;
  hasOutstandingInvite: boolean;
  /** False while the member has no PIN yet (belum aktif on devices). */
  hasPin: boolean;
  id: string;
  isActive: boolean;
  name: string;
  role: string;
  updatedAt: string;
}

export async function listTeam(merchantId: string): Promise<TeamMember[]> {
  const result = throwIfError(
    await eden.api.v1.staff.list.post({ merchantId })
  );
  const data = result as { staff?: Record<string, unknown>[] } | null;
  return (data?.staff ?? []).map((row) => ({
    createdAt: String(row.createdAt ?? ""),
    hasOutstandingInvite: row.hasOutstandingInvite === true,
    hasPin: row.hasPin === true,
    id: String(row.id),
    isActive: row.isActive === true,
    name: String(row.name ?? ""),
    role: String(row.role ?? "cashier"),
    updatedAt: String(row.updatedAt ?? ""),
  }));
}

export async function updateTeamMember(
  staffId: string,
  changes: { name?: string; role?: "cashier" | "manager" }
): Promise<void> {
  await eden.api.v1.staff.update.post({ id: staffId, ...changes });
}

export async function inviteTeamMember(
  staffId: string
): Promise<{ code: string; expiresAt: string }> {
  const result = throwIfError(await eden.api.v1.staff.invite.post({ staffId }));
  const data = result as Partial<{ code: string; expiresAt: string }> | null;
  if (!(data?.code && data.expiresAt)) {
    throw new Error("Invite generation returned incomplete data");
  }
  return { code: data.code, expiresAt: data.expiresAt };
}

export async function resetTeamMemberPin(
  staffId: string,
  pin: string
): Promise<void> {
  await eden.api.v1.staff["update-pin"].post({ id: staffId, pin });
}

export async function deactivateTeamMember(staffId: string): Promise<void> {
  await eden.api.v1.staff.delete.post({ id: staffId });
}

export async function loginElevated(
  email: string,
  password: string
): Promise<string> {
  const result = throwIfError(
    await eden.api.v1.auth.login.post({ email, password })
  );
  const data = result as Partial<{ sessionToken: string }> | null;
  if (!data?.sessionToken) {
    throw new Error("Login returned no session");
  }
  return data.sessionToken;
}

export async function getCurrentCloudStaff(
  merchantId: string
): Promise<CurrentCloudStaff> {
  const result = throwIfError(
    await eden.api.v1.staff.current.post({ merchantId })
  );
  return {
    claimed: result.claimed,
    reason:
      result.reason === ""
        ? undefined
        : (result.reason as CurrentCloudStaff["reason"]),
    staff: result.staff
      ? {
          id: result.staff.id,
          isActive: result.staff.isActive,
          merchantId: result.staff.merchantId,
          name: result.staff.name,
          outletId: result.staff.outletId,
          role: result.staff.role as "cashier" | "manager" | "owner",
        }
      : null,
  };
}

export async function isCloudAuthenticated(): Promise<boolean> {
  const token = await AuthStorage.getToken();
  return token !== null;
}

export type {
  ApiUser,
  CurrentCloudStaff,
  Merchant,
  Outlet,
  Register,
  SessionMerchant,
};
export { ApiError };
