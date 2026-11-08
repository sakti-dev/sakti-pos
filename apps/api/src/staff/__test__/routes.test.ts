import { afterEach, describe, expect, test, vi } from "vitest";

const INVITE_CODE = /^[A-Z0-9]{8}$/;
const PIN_HASH = /^[0-9a-f]{32}:[0-9a-f]{64}$/;

const mockInsert = vi.fn();
const mockSelect = vi.fn();
const mockUpdate = vi.fn();
type MockFn = ReturnType<typeof vi.fn>;
interface MockDb {
  delete: MockFn;
  insert: typeof mockInsert;
  select: typeof mockSelect;
  transaction: (fn: (tx: MockDb) => Promise<unknown>) => Promise<unknown>;
  update: typeof mockUpdate;
}

const mockDb: MockDb = {
  delete: vi.fn(),
  insert: mockInsert,
  select: mockSelect,
  transaction: async (fn) => await fn(mockDb),
  update: mockUpdate,
};

vi.mock("../../db", () => ({
  db: mockDb,
}));

const mockValidateSession = vi.fn();
vi.mock("../../lib/auth", () => ({
  narvik: {
    createSession: vi.fn(),
    invalidateSession: vi.fn(),
    cookieName: "narvik_session",
    validateSession: (...args: unknown[]) => mockValidateSession(...args),
    createCookie: vi.fn(() => ({ serialize: () => "narvik_session=test" })),
    createBlankCookie: vi.fn(() => ({
      serialize: () => "narvik_session=; Max-Age=0",
    })),
  },
}));

vi.mock("cloudflare:workers", () => ({
  env: {
    BUSINESS_TURSO_DATABASE_URL: "http://127.0.0.1:8080",
    BUSINESS_TURSO_AUTH_TOKEN: "",
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
    API_URL: "http://localhost:3001",
    NODE_ENV: "development",
  },
}));

const { staffRoutes } = await import("../routes");

function makeJsonRequest(
  path: string,
  options: { body?: unknown; cookie?: string; method?: string } = {}
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (options.cookie) {
    headers.cookie = options.cookie;
  }

  const request = new Request(`http://localhost${path}`, {
    body: options.body ? JSON.stringify(options.body) : undefined,
    headers,
    method: options.method ?? "POST",
  });

  return staffRoutes.compile().handle(request);
}

function mockSelectQueue(rowsByCall: unknown[][]) {
  let callIndex = 0;
  mockSelect.mockImplementation(() => ({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockImplementation(() => {
          const rows = rowsByCall[callIndex] ?? [];
          callIndex += 1;
          return rows;
        }),
      }),
    }),
  }));
}

describe("staff JSON routes", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("POST /api/v1/staff/current returns 401 when unauthenticated", async () => {
    const response = await makeJsonRequest("/api/v1/staff/current", {
      body: { merchantId: "merchant-1" },
    });

    expect(response.status).toBe(401);
  });

  test("POST /api/v1/staff/current claims the owner staff row", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelectQueue([
      [{ id: "um-1", role: "owner" }],
      [],
      [
        {
          createdAt: "2026-05-10T00:00:00.000Z",
          id: "staff-1",
          isActive: true,
          merchantId: "merchant-1",
          name: "Owner",
          outletId: "outlet-1",
          pin: "pin-hash",
          role: "owner",
          updatedAt: "2026-05-10T00:00:00.000Z",
        },
      ],
    ]);

    const updateValues = vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([
          {
            createdAt: "2026-05-10T00:00:00.000Z",
            id: "staff-1",
            isActive: true,
            merchantId: "merchant-1",
            name: "Owner",
            outletId: "outlet-1",
            pin: "pin-hash",
            role: "owner",
            updatedAt: "2026-05-10T00:00:00.000Z",
          },
        ]),
      }),
    });
    mockUpdate.mockReturnValue({
      set: updateValues,
    });
    mockInsert.mockReturnValue({
      values: vi.fn().mockResolvedValue(undefined),
    });

    const response = await makeJsonRequest("/api/v1/staff/current", {
      body: { merchantId: "merchant-1" },
      cookie: "narvik_session=valid-token",
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    expect(decoded.claimed).toBe(true);
    expect(decoded.hasStaff).toBe(true);
    expect((decoded.staff as Record<string, unknown>)?.id).toBe("staff-1");
    expect(updateValues).toHaveBeenCalledWith(
      expect.objectContaining({ cloudUserId: "user-1" })
    );
  });

  test("POST /api/v1/staff/create creates a PIN-less staff member", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelectQueue([[{ id: "um-1" }]]);

    const insertValues = vi.fn().mockReturnValue({
      returning: vi.fn().mockResolvedValue([
        {
          createdAt: "2026-05-10T00:00:00.000Z",
          id: "staff-1",
          isActive: true,
          merchantId: "merchant-1",
          name: "Cashier",
          outletId: "outlet-1",
          pin: null,
          role: "cashier",
          staffInviteExpiresAt: null,
          updatedAt: "2026-05-10T00:00:00.000Z",
        },
      ]),
    });
    mockInsert.mockImplementation(() => ({ values: insertValues }));

    const response = await makeJsonRequest("/api/v1/staff/create", {
      body: {
        merchantId: "merchant-1",
        name: "Cashier",
        outletId: "outlet-1",
        role: "cashier",
      },
      cookie: "narvik_session=valid-token",
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    const staff = decoded.staff as Record<string, unknown>;
    expect(staff.name).toBe("Cashier");
    // No temp PIN anymore: team members start PIN-less (belum aktif) and set
    // their own PIN at join or tablet activation.
    expect(staff.hasPin).toBe(false);
    expect(staff.mustChangePin).toBeUndefined();
    const values = insertValues.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(values.pin).toBeNull();
    expect(values.mustChangePin).toBeUndefined();
  });

  test("POST /api/v1/staff/create stores the onboarding owner's own PIN", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelectQueue([[{ id: "um-1" }]]);

    const insertValues = vi.fn().mockReturnValue({
      returning: vi.fn().mockResolvedValue([
        {
          createdAt: "2026-05-10T00:00:00.000Z",
          id: "staff-owner",
          isActive: true,
          merchantId: "merchant-1",
          name: "Owner",
          outletId: null,
          pin: "hash",
          role: "owner",
          staffInviteExpiresAt: null,
          updatedAt: "2026-05-10T00:00:00.000Z",
        },
      ]),
    });
    mockInsert.mockImplementation(() => ({ values: insertValues }));

    const response = await makeJsonRequest("/api/v1/staff/create", {
      body: {
        merchantId: "merchant-1",
        name: "Owner",
        pin: "123456",
        role: "owner",
      },
      cookie: "narvik_session=valid-token",
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    expect((decoded.staff as Record<string, unknown>)?.hasPin).toBe(true);
    const values = insertValues.mock.calls[0]?.[0] as Record<string, unknown>;
    // The owner typed this PIN themselves — stored hashed, final, with no
    // forced-change flag (mustChangePin no longer exists).
    expect(values.pin).toMatch(PIN_HASH);
    expect(values.mustChangePin).toBeUndefined();
  });

  test("POST /api/v1/staff/create stores null outletId when omitted or empty", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelectQueue([[{ id: "um-1" }]]);

    const insertValues = vi.fn().mockReturnValue({
      returning: vi.fn().mockResolvedValue([
        {
          createdAt: "2026-05-10T00:00:00.000Z",
          id: "staff-1",
          isActive: true,
          merchantId: "merchant-1",
          name: "Cashier",
          outletId: null,
          pin: null,
          role: "cashier",
          staffInviteExpiresAt: null,
          updatedAt: "2026-05-10T00:00:00.000Z",
        },
      ]),
    });
    mockInsert.mockImplementation(() => ({ values: insertValues }));

    const response = await makeJsonRequest("/api/v1/staff/create", {
      body: {
        merchantId: "merchant-1",
        name: "Cashier",
        outletId: "",
      },
      cookie: "narvik_session=valid-token",
    });

    expect(response.status).toBe(200);
    const values = insertValues.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(values.outletId).toBeNull();
  });

  test("POST /api/v1/staff/list returns staff rows", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelect
      .mockImplementationOnce(() => ({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{ id: "um-1" }]),
          }),
        }),
      }))
      .mockImplementationOnce(() => ({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([
            {
              createdAt: "2026-05-10T00:00:00.000Z",
              id: "staff-1",
              isActive: true,
              merchantId: "merchant-1",
              name: "Cashier",
              outletId: "outlet-1",
              pin: "hash",
              role: "cashier",
              updatedAt: "2026-05-10T00:00:00.000Z",
            },
          ]),
        }),
      }));

    const response = await makeJsonRequest("/api/v1/staff/list", {
      body: { merchantId: "merchant-1" },
      cookie: "narvik_session=valid-token",
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    expect(decoded.staff).toHaveLength(1);
    const first = (decoded.staff as Record<string, unknown>[])[0];
    expect(first?.name).toBe("Cashier");
    expect(first?.hasPin).toBe(true);
  });

  test("POST /api/v1/staff/update-pin updates the pin as a final owner-set PIN", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelectQueue([[{ merchantId: "merchant-1" }], [{ id: "um-1" }]]);

    const updateSet = vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([
          {
            createdAt: "2026-05-10T00:00:00.000Z",
            id: "staff-1",
            isActive: true,
            merchantId: "merchant-1",
            name: "Cashier",
            outletId: "outlet-1",
            pin: "hash",
            role: "cashier",
            updatedAt: "2026-05-10T00:01:00.000Z",
          },
        ]),
      }),
    });
    mockUpdate.mockReturnValue({ set: updateSet });

    const response = await makeJsonRequest("/api/v1/staff/update-pin", {
      body: { id: "staff-1", pin: "654321" },
      cookie: "narvik_session=valid-token",
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    expect((decoded.staff as Record<string, unknown>)?.id).toBe("staff-1");
    // An owner-set reset is FINAL — no temporary-PIN flag exists anymore.
    const setArg = updateSet.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(setArg.mustChangePin).toBeUndefined();
    expect(setArg.pin).toMatch(PIN_HASH);
  });

  test("POST /api/v1/staff/delete deactivates staff", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelectQueue([[{ merchantId: "merchant-1" }], [{ id: "um-1" }]]);
    mockUpdate.mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(undefined),
      }),
    });
    mockInsert.mockReturnValue({
      values: vi.fn().mockResolvedValue(undefined),
    });

    const response = await makeJsonRequest("/api/v1/staff/delete", {
      body: { id: "staff-1" },
      cookie: "narvik_session=valid-token",
    });

    expect(response.status).toBe(200);
    expect(((await response.json()) as Record<string, unknown>).success).toBe(
      true
    );
  });

  test("POST /api/v1/staff/create still accepts owner role for onboarding", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelectQueue([[{ id: "um-1" }]]);

    mockInsert.mockImplementation(() => ({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([
          {
            createdAt: "2026-05-10T00:00:00.000Z",
            id: "staff-owner",
            isActive: true,
            merchantId: "merchant-1",
            name: "Owner",
            outletId: null,
            pin: "hash",
            role: "owner",
            staffInviteExpiresAt: null,
            updatedAt: "2026-05-10T00:00:00.000Z",
          },
        ]),
      }),
    }));

    const response = await makeJsonRequest("/api/v1/staff/create", {
      body: {
        merchantId: "merchant-1",
        name: "Owner",
        pin: "123456",
        role: "owner",
      },
      cookie: "narvik_session=valid-token",
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    expect((decoded.staff as Record<string, unknown>)?.role).toBe("owner");
  });

  test("POST /api/v1/staff/delete refuses to deactivate an owner row", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelectQueue([[{ merchantId: "merchant-1", role: "owner" }]]);

    const response = await makeJsonRequest("/api/v1/staff/delete", {
      body: { id: "staff-owner" },
      cookie: "narvik_session=valid-token",
    });

    expect(response.status).toBe(400);
    expect(((await response.json()) as Record<string, unknown>).error).toBe(
      "Tidak bisa menonaktifkan pemilik toko"
    );
  });

  test("POST /api/v1/staff/update refuses role changes on owner rows", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelectQueue([
      [{ merchantId: "merchant-1", isActive: true, role: "owner" }],
      [{ id: "um-1" }],
    ]);

    const response = await makeJsonRequest("/api/v1/staff/update", {
      body: { id: "staff-owner", role: "cashier" },
      cookie: "narvik_session=valid-token",
    });

    expect(response.status).toBe(400);
    expect(((await response.json()) as Record<string, unknown>).error).toBe(
      "Peran pemilik toko tidak bisa diubah"
    );
  });

  test("POST /api/v1/staff/invite generates a code and stores it with expiry", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelectQueue([
      [{ merchantId: "merchant-1", isActive: true }],
      [{ id: "um-1" }],
    ]);

    const updateSet = vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([
          {
            createdAt: "2026-05-10T00:00:00.000Z",
            id: "staff-1",
            isActive: true,
            merchantId: "merchant-1",
            name: "Sinta",
            outletId: null,
            role: "cashier",
            staffInviteCode: "AB12CD34",
            staffInviteExpiresAt: new Date(
              Date.now() + 3_600_000
            ).toISOString(),
            updatedAt: "2026-05-10T00:00:00.000Z",
          },
        ]),
      }),
    });
    mockUpdate.mockReturnValue({ set: updateSet });

    const response = await makeJsonRequest("/api/v1/staff/invite", {
      body: { staffId: "staff-1" },
      cookie: "narvik_session=valid-token",
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    expect(decoded.code).toMatch(INVITE_CODE);
    expect(typeof decoded.expiresAt).toBe("string");

    const setArg = updateSet.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(setArg.staffInviteCode).toBe(decoded.code);
    expect(typeof setArg.syncUpdatedAt).toBe("number");
  });
});
