import { afterEach, describe, expect, test, vi } from "vitest";

const HASH64 = /^[0-9a-f]{64}$/;
const PIN_HASH = /^[0-9a-f]{32}:[0-9a-f]{64}$/;
const DEVICE_TOKEN = /^sakti_dev_/;

const mockInsert = vi.fn();
const mockSelect = vi.fn();
const mockUpdate = vi.fn();

const mockDb = {
  delete: vi.fn(),
  insert: mockInsert,
  select: mockSelect,
  transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
    await fn(mockDb),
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

const { devicesRoutes } = await import("../routes");
const {
  generateDeviceToken,
  hashDeviceToken,
  isDeviceToken,
  resolveDeviceScope,
} = await import("../service");

function makeJsonRequest(
  path: string,
  options: { body?: unknown; bearer?: string; method?: string } = {}
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (options.bearer) {
    headers.authorization = `Bearer ${options.bearer}`;
  }

  return new Request(`http://localhost${path}`, {
    body: options.body ? JSON.stringify(options.body) : undefined,
    headers,
    method: options.method ?? "POST",
  });
}

function selectChain(endValue: unknown) {
  const limit = vi.fn().mockResolvedValue(endValue);
  return {
    from: vi.fn().mockReturnValue({
      innerJoin: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit,
        }),
      }),
      where: vi.fn().mockReturnValue({
        limit,
        // Ordered chains (first-outlet / first-register resolution) go
        // through orderBy before limit.
        orderBy: vi.fn().mockReturnValue({ limit }),
      }),
    }),
  };
}

describe("device token service", () => {
  test("tokens carry the device prefix and hash round-trips", async () => {
    const token = generateDeviceToken();
    expect(isDeviceToken(token)).toBe(true);
    expect(isDeviceToken("narvik-session-token")).toBe(false);

    const hash = await hashDeviceToken(token);
    expect(hash).toMatch(HASH64);
    expect(await hashDeviceToken(token)).toBe(hash);
    expect(await hashDeviceToken(`${token}x`)).not.toBe(hash);
  });

  test("all device tokens resolve to merchant scope (merchant-keyed tables)", () => {
    for (const device of [
      {
        id: "d1",
        merchantId: "m-1",
        outletId: "o-1",
        registerId: "r-1",
        staffId: null,
      },
      {
        id: "d2",
        merchantId: "m-1",
        outletId: null,
        registerId: null,
        staffId: "s-1",
      },
    ]) {
      expect(
        resolveDeviceScope({
          ...device,
          tokenHash: "h",
          createdAt: "",
          lastSeenAt: null,
          revokedAt: null,
        })
      ).toEqual({ scopeId: "m-1", scopeType: "merchant" });
    }
  });
});

describe("devices JSON routes", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("POST /api/v1/devices/join returns 404 for unknown code", async () => {
    mockSelect.mockReturnValue(selectChain([]));

    const response = await devicesRoutes
      .compile()
      .handle(
        makeJsonRequest("/api/v1/devices/join", { body: { code: "AB12CD34" } })
      );

    expect(response.status).toBe(404);
    expect(((await response.json()) as Record<string, unknown>).error).toBe(
      "Kode tidak ditemukan"
    );
  });

  test("POST /api/v1/devices/join returns 410 for expired code", async () => {
    mockSelect.mockReturnValue(
      selectChain([
        {
          staffId: "s-1",
          staffName: "Sinta",
          staffRole: "cashier",
          staffOutletId: null,
          merchantId: "m-1",
          inviteExpiresAt: new Date(Date.now() - 1000).toISOString(),
          merchantName: "Kopi Senja",
          isActive: true,
        },
      ])
    );

    const response = await devicesRoutes
      .compile()
      .handle(
        makeJsonRequest("/api/v1/devices/join", { body: { code: "AB12CD34" } })
      );

    expect(response.status).toBe(410);
    expect(((await response.json()) as Record<string, unknown>).error).toBe(
      "Kode sudah kadaluarsa"
    );
  });

  test("POST /api/v1/devices/join returns 403 for deactivated staff", async () => {
    mockSelect.mockReturnValue(
      selectChain([
        {
          staffId: "s-1",
          staffName: "Sinta",
          staffRole: "cashier",
          staffOutletId: null,
          merchantId: "m-1",
          inviteExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          merchantName: "Kopi Senja",
          isActive: false,
        },
      ])
    );

    const response = await devicesRoutes
      .compile()
      .handle(
        makeJsonRequest("/api/v1/devices/join", { body: { code: "AB12CD34" } })
      );

    expect(response.status).toBe(403);
  });

  test("POST /api/v1/devices/join mints a staff-bound token and clears the code", async () => {
    mockSelect.mockReturnValue(
      selectChain([
        {
          staffId: "s-1",
          staffName: "Sinta",
          staffRole: "cashier",
          staffOutletId: null,
          merchantId: "m-1",
          inviteExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          merchantName: "Kopi Senja",
          isActive: true,
          staffPin: null,
        },
      ])
    );

    const setFn = vi
      .fn()
      .mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
    mockUpdate.mockReturnValue({ set: setFn });
    mockInsert.mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([
          {
            id: "d-1",
            merchantId: "m-1",
            outletId: null,
            registerId: null,
            staffId: "s-1",
            tokenHash: "hash",
            createdAt: new Date().toISOString(),
            lastSeenAt: null,
            revokedAt: null,
          },
        ]),
      }),
    });

    const response = await devicesRoutes
      .compile()
      .handle(
        makeJsonRequest("/api/v1/devices/join", { body: { code: "AB12CD34" } })
      );

    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(String(body.deviceToken)).toMatch(DEVICE_TOKEN);
    expect(body.staffId).toBe("s-1");
    expect(body.merchantId).toBe("m-1");
    // A never-activated karyawan joins PIN-less: the join page asks them to
    // set their own PIN next.
    expect(body.hasPin).toBe(false);
    expect(body.mustChangePin).toBeUndefined();

    const setArg = setFn.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(setArg.staffInviteCode).toBeNull();
    expect(setArg.staffInviteExpiresAt).toBeNull();
    expect(typeof setArg.syncUpdatedAt).toBe("number");
  });

  test("POST /api/v1/devices/join reports hasPin when the staff row already has a PIN", async () => {
    mockSelect.mockReturnValue(
      selectChain([
        {
          staffId: "s-1",
          staffName: "Sinta",
          staffRole: "cashier",
          staffOutletId: null,
          merchantId: "m-1",
          inviteExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          merchantName: "Kopi Senja",
          isActive: true,
          staffPin: "hash",
        },
      ])
    );
    mockUpdate.mockReturnValue({
      set: vi
        .fn()
        .mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) }),
    });
    mockInsert.mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([
          {
            id: "d-1",
            merchantId: "m-1",
            outletId: null,
            registerId: null,
            staffId: "s-1",
            tokenHash: "hash",
            createdAt: new Date().toISOString(),
            lastSeenAt: null,
            revokedAt: null,
          },
        ]),
      }),
    });

    const response = await devicesRoutes
      .compile()
      .handle(
        makeJsonRequest("/api/v1/devices/join", { body: { code: "AB12CD34" } })
      );

    expect(response.status).toBe(200);
    // Owner reset the PIN from the detail page before the karyawan ever
    // joined — the join flow must NOT ask them to overwrite it.
    expect(((await response.json()) as Record<string, unknown>).hasPin).toBe(
      true
    );
  });

  test("POST /api/v1/devices/register requires a session", async () => {
    const response = await devicesRoutes.compile().handle(
      makeJsonRequest("/api/v1/devices/register", {
        body: { outletId: "o-1", registerId: "r-1" },
      })
    );

    expect(response.status).toBe(401);
  });

  test("POST /api/v1/devices/register returns 404 for unknown outlet", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelect.mockReturnValue(selectChain([]));

    const response = await devicesRoutes.compile().handle(
      makeJsonRequest("/api/v1/devices/register", {
        bearer: "session-token",
        body: { outletId: "o-1", registerId: "r-1" },
      })
    );

    expect(response.status).toBe(404);
    expect(((await response.json()) as Record<string, unknown>).error).toBe(
      "Outlet not found"
    );
  });

  test("POST /api/v1/devices/register returns 403 without membership", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelect
      .mockImplementationOnce(() =>
        selectChain([
          {
            id: "o-1",
            merchantId: "m-1",
            name: "Kemang",
            timezone: "Asia/Jakarta",
          },
        ])
      )
      .mockImplementationOnce(() => selectChain([]));

    const response = await devicesRoutes.compile().handle(
      makeJsonRequest("/api/v1/devices/register", {
        bearer: "session-token",
        body: { outletId: "o-1", registerId: "r-1" },
      })
    );

    expect(response.status).toBe(403);
  });

  test("POST /api/v1/devices/register mints a register-bound token", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelect
      .mockImplementationOnce(() =>
        selectChain([
          {
            id: "o-1",
            merchantId: "m-1",
            name: "Kemang",
            timezone: "Asia/Jakarta",
          },
        ])
      )
      .mockImplementationOnce(() => selectChain([{ id: "um-1" }]))
      .mockImplementationOnce(() =>
        selectChain([
          {
            id: "r-1",
            outletId: "o-1",
            name: "Register 1",
            shortId: "ABC123",
          },
        ])
      );

    mockInsert.mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([
          {
            id: "d-2",
            merchantId: "m-1",
            outletId: "o-1",
            registerId: "r-1",
            staffId: null,
            tokenHash: "hash",
            createdAt: new Date().toISOString(),
            lastSeenAt: null,
            revokedAt: null,
          },
        ]),
      }),
    });

    const response = await devicesRoutes.compile().handle(
      makeJsonRequest("/api/v1/devices/register", {
        bearer: "session-token",
        body: { outletId: "o-1", registerId: "r-1" },
      })
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(String(body.deviceToken)).toMatch(DEVICE_TOKEN);
    expect((body.register as Record<string, unknown>).id).toBe("r-1");
    expect((body.outlet as Record<string, unknown>).merchantId).toBe("m-1");
  });

  test("POST /api/v1/devices/revoke returns 404 for unknown device", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelect.mockReturnValue(selectChain([]));

    const response = await devicesRoutes.compile().handle(
      makeJsonRequest("/api/v1/devices/revoke", {
        bearer: "session-token",
        body: { deviceId: "d-x" },
      })
    );

    expect(response.status).toBe(404);
  });

  test("POST /api/v1/devices/revoke sets revokedAt once", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });
    mockSelect
      .mockImplementationOnce(() =>
        selectChain([{ merchantId: "m-1", revokedAt: null }])
      )
      .mockImplementationOnce(() => selectChain([{ id: "um-1" }]));

    const revokeUpdate = vi.fn().mockResolvedValue(undefined);
    mockUpdate.mockReturnValue({
      set: vi.fn().mockReturnValue({ where: revokeUpdate }),
    });

    const response = await devicesRoutes.compile().handle(
      makeJsonRequest("/api/v1/devices/revoke", {
        bearer: "session-token",
        body: { deviceId: "d-1" },
      })
    );

    expect(response.status).toBe(200);
    expect(((await response.json()) as Record<string, unknown>).success).toBe(
      true
    );
    expect(revokeUpdate).toHaveBeenCalled();
  });

  describe("POST /api/v1/devices/update-own-pin (initial PIN set at join)", () => {
    const DEVICE_ROW = {
      id: "d-1",
      merchantId: "m-1",
      outletId: null,
      registerId: null,
      staffId: "s-1",
      tokenHash: "hash",
      createdAt: "2026-05-10T00:00:00.000Z",
      lastSeenAt: null,
      revokedAt: null,
    };

    function mockDeviceThenStaff(staffRow: unknown) {
      mockSelect
        .mockImplementationOnce(() => selectChain([DEVICE_ROW]))
        .mockImplementationOnce(() => selectChain([staffRow]));
    }

    function mockPinUpdate() {
      const updateSet = vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ id: "s-1" }]),
        }),
      });
      mockUpdate.mockReturnValue({ set: updateSet });
      return updateSet;
    }

    // Honest precondition: the caller is a freshly joined device holding NO
    // cloud session. clearAllMocks does not reset earlier implementations,
    // so explicitly clear the session mock — this route must work (and the
    // auth gate must come from the device token check alone) with none.
    mockValidateSession.mockResolvedValue(null);

    test("sets the initial PIN with no current PIN required", async () => {
      // Freshly joined device: the single-use invite code already vouched
      // for the person, so the row is PIN-less and no currentPin exists.
      mockDeviceThenStaff({ pin: null, isActive: true });
      const updateSet = mockPinUpdate();

      const response = await devicesRoutes.compile().handle(
        makeJsonRequest("/api/v1/devices/update-own-pin", {
          bearer: "sakti_dev_token",
          body: { newPin: "123456" },
        })
      );

      expect(response.status).toBe(200);
      expect(((await response.json()) as Record<string, unknown>).ok).toBe(
        true
      );
      const setArg = updateSet.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(setArg.pin).toMatch(PIN_HASH);
      expect(setArg.mustChangePin).toBeUndefined();
    });

    test("returns 409 when the staff row already has a PIN", async () => {
      mockDeviceThenStaff({ pin: "hash", isActive: true });

      const response = await devicesRoutes.compile().handle(
        makeJsonRequest("/api/v1/devices/update-own-pin", {
          bearer: "sakti_dev_token",
          body: { newPin: "123456" },
        })
      );

      // The join page skips the PIN step for these rows; a direct call must
      // not silently overwrite the PIN the owner handed over.
      expect(response.status).toBe(409);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    test("returns 401 for a non-device bearer token", async () => {
      const response = await devicesRoutes.compile().handle(
        makeJsonRequest("/api/v1/devices/update-own-pin", {
          bearer: "cloud-session-token",
          body: { newPin: "123456" },
        })
      );

      expect(response.status).toBe(401);
    });
  });

  describe("POST /api/v1/devices/context", () => {
    const DEVICE_STAFF_BOUND = {
      id: "d-1",
      merchantId: "m-1",
      outletId: null,
      registerId: null,
      staffId: "s-1",
      tokenHash: "hash",
      createdAt: "2026-05-10T00:00:00.000Z",
      lastSeenAt: null,
      revokedAt: null,
    };
    const OUTLET_KEMANG = {
      id: "o-1",
      merchantId: "m-1",
      name: "Kemang",
      timezone: "Asia/Jakarta",
    };
    const REGISTER_1 = {
      id: "r-1",
      outletId: "o-1",
      name: "Register 1",
      shortId: "ABC123",
    };

    test("resolves the staff row's outlet and returns its first register", async () => {
      mockValidateSession.mockResolvedValue(null);
      mockSelect
        .mockImplementationOnce(() => selectChain([DEVICE_STAFF_BOUND]))
        .mockImplementationOnce(() => selectChain([{ outletId: "o-1" }]))
        .mockImplementationOnce(() => selectChain([OUTLET_KEMANG]))
        .mockImplementationOnce(() => selectChain([REGISTER_1]));

      const response = await devicesRoutes.compile().handle(
        makeJsonRequest("/api/v1/devices/context", {
          bearer: "sakti_dev_token",
          body: {},
        })
      );

      expect(response.status).toBe(200);
      const body = (await response.json()) as Record<string, unknown>;
      expect((body.outlet as Record<string, unknown>).id).toBe("o-1");
      expect((body.register as Record<string, unknown>).id).toBe("r-1");
      expect(mockInsert).not.toHaveBeenCalled();
    });

    test("creates Register 1 when the outlet has no active register", async () => {
      mockValidateSession.mockResolvedValue(null);
      mockSelect
        .mockImplementationOnce(() => selectChain([DEVICE_STAFF_BOUND]))
        .mockImplementationOnce(() => selectChain([{ outletId: "o-1" }]))
        .mockImplementationOnce(() => selectChain([OUTLET_KEMANG]))
        .mockImplementationOnce(() => selectChain([]));
      const insertValues = vi.fn().mockReturnValue({
        returning: vi
          .fn()
          .mockResolvedValue([
            { ...REGISTER_1, id: "r-new", name: "Register 1" },
          ]),
      });
      mockInsert.mockReturnValue({ values: insertValues });

      const response = await devicesRoutes.compile().handle(
        makeJsonRequest("/api/v1/devices/context", {
          bearer: "sakti_dev_token",
          body: {},
        })
      );

      expect(response.status).toBe(200);
      const body = (await response.json()) as Record<string, unknown>;
      const register = body.register as Record<string, unknown>;
      expect(register.id).toBe("r-new");
      const values = insertValues.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(values.name).toBe("Register 1");
      expect(values.outletId).toBe("o-1");
    });

    test("falls back to the merchant's first outlet when the staff row has none", async () => {
      mockValidateSession.mockResolvedValue(null);
      mockSelect
        .mockImplementationOnce(() => selectChain([DEVICE_STAFF_BOUND]))
        .mockImplementationOnce(() => selectChain([{ outletId: null }]))
        .mockImplementationOnce(() =>
          selectChain([{ ...OUTLET_KEMANG, id: "o-9", name: "Lengkap" }])
        )
        .mockImplementationOnce(() => selectChain([REGISTER_1]));

      const response = await devicesRoutes.compile().handle(
        makeJsonRequest("/api/v1/devices/context", {
          bearer: "sakti_dev_token",
          body: {},
        })
      );

      expect(response.status).toBe(200);
      const body = (await response.json()) as Record<string, unknown>;
      expect((body.outlet as Record<string, unknown>).id).toBe("o-9");
    });

    test("accepts an explicit outlet from the switcher", async () => {
      mockValidateSession.mockResolvedValue(null);
      mockSelect
        .mockImplementationOnce(() => selectChain([DEVICE_STAFF_BOUND]))
        .mockImplementationOnce(() =>
          selectChain([{ ...OUTLET_KEMANG, id: "o-2", name: "Bintaro" }])
        )
        .mockImplementationOnce(() => selectChain([REGISTER_1]));

      const response = await devicesRoutes.compile().handle(
        makeJsonRequest("/api/v1/devices/context", {
          bearer: "sakti_dev_token",
          body: { outletId: "o-2" },
        })
      );

      expect(response.status).toBe(200);
      const body = (await response.json()) as Record<string, unknown>;
      expect((body.outlet as Record<string, unknown>).id).toBe("o-2");
    });

    test("returns 403 for an outlet outside the device's merchant", async () => {
      mockValidateSession.mockResolvedValue(null);
      mockSelect
        .mockImplementationOnce(() => selectChain([DEVICE_STAFF_BOUND]))
        .mockImplementationOnce(() =>
          selectChain([{ ...OUTLET_KEMANG, merchantId: "m-2" }])
        );

      const response = await devicesRoutes.compile().handle(
        makeJsonRequest("/api/v1/devices/context", {
          bearer: "sakti_dev_token",
          body: { outletId: "o-other" },
        })
      );

      expect(response.status).toBe(403);
    });

    test("returns 401 for a non-device bearer token", async () => {
      const response = await devicesRoutes.compile().handle(
        makeJsonRequest("/api/v1/devices/context", {
          bearer: "cloud-session-token",
          body: {},
        })
      );

      expect(response.status).toBe(401);
    });
  });
});
