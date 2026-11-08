import { afterEach, describe, expect, test, vi } from "vitest";

const mockInsert = vi.fn();
const mockSelect = vi.fn();

vi.mock("../../db", () => ({
  db: {
    insert: (...args: unknown[]) => mockInsert(...args),
    select: (...args: unknown[]) => mockSelect(...args),
  },
}));

const mockValidateSession = vi.fn();
vi.mock("../../lib/auth", () => ({
  narvik: {
    createSession: vi.fn().mockResolvedValue({ token: "session-token-123" }),
    invalidateSession: vi.fn().mockResolvedValue(undefined),
    cookieName: "narvik_session",
    validateSession: (...args: unknown[]) => mockValidateSession(...args),
    createCookie: vi.fn(() => ({ serialize: () => "narvik_session=test" })),
    createBlankCookie: vi.fn(() => ({
      serialize: () => "narvik_session=; Max-Age=0",
    })),
  },
}));

const mockJwtVerify = vi.fn();
vi.mock("jose", () => ({
  createLocalJWKSet: vi.fn(() => "mock-jwks"),
  jwtVerify: (...args: unknown[]) => mockJwtVerify(...args),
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

const { authRoutes } = await import("../routes");

function makeJsonRequest(
  path: string,
  options: {
    body?: unknown;
    cookie?: string;
    method?: string;
  } = {}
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
  const app = authRoutes.compile();
  return app.handle(request);
}

describe("POST /api/v1/auth/register", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("registers a new user without role or shopId", async () => {
    mockSelect.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    });

    const now = new Date().toISOString();
    const insertedValues: Record<string, unknown>[] = [];
    mockInsert.mockReturnValue({
      values: vi.fn().mockImplementation((vals: Record<string, unknown>) => {
        insertedValues.push(vals);
        return {
          returning: vi.fn().mockResolvedValue([
            {
              id: vals.id,
              email: vals.email,
              name: vals.name,
              createdAt: now,
              updatedAt: now,
            },
          ]),
        };
      }),
    });

    const response = await makeJsonRequest("/api/v1/auth/register", {
      body: {
        email: "test@example.com",
        name: "Test User",
        password: "password123",
      },
      method: "POST",
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    expect(decoded.sessionToken).toBe("session-token-123");
    expect((decoded.user as Record<string, unknown>).email).toBe(
      "test@example.com"
    );
    expect(insertedValues[0]).not.toHaveProperty("role");
    expect(insertedValues[0]).not.toHaveProperty("shopId");
  });

  test("returns 409 when email already registered", async () => {
    mockSelect.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([{ id: "user-1" }]),
        }),
      }),
    });

    const response = await makeJsonRequest("/api/v1/auth/register", {
      body: {
        email: "test@example.com",
        name: "Test User",
        password: "password123",
      },
      method: "POST",
    });

    expect(response.status).toBe(409);
    expect(((await response.json()) as Record<string, unknown>).error).toBe(
      "Email already registered"
    );
  });

  test("validates password minimum length", async () => {
    const response = await makeJsonRequest("/api/v1/auth/register", {
      body: {
        email: "test@example.com",
        name: "Test User",
        password: "short",
      },
      method: "POST",
    });

    expect(response.status).toBe(422);
  });
});

describe("POST /api/v1/auth/login", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("returns 401 for non-existent user", async () => {
    mockSelect.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([undefined]),
        }),
      }),
    });

    const response = await makeJsonRequest("/api/v1/auth/login", {
      body: {
        email: "nonexistent@example.com",
        password: "password123",
      },
      method: "POST",
    });

    expect(response.status).toBe(401);
    expect(((await response.json()) as Record<string, unknown>).error).toBe(
      "Invalid email or password"
    );
  });
});

describe("POST /api/v1/auth/session", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("returns empty session when no session cookie", async () => {
    const response = await makeJsonRequest("/api/v1/auth/session", {
      method: "POST",
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    expect(decoded.hasUser).toBe(false);
    expect(decoded.user).toBeUndefined();
    expect(decoded.merchants).toEqual([]);
  });

  test("returns user with merchants when session is valid", async () => {
    mockValidateSession.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
    });

    let selectCallCount = 0;
    mockSelect.mockImplementation(() => ({
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue([
            {
              merchantId: "merchant-1",
              name: "Warung",
              role: "owner",
            },
          ]),
        }),
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockImplementation(() => {
            selectCallCount++;
            if (selectCallCount === 1) {
              return [
                {
                  id: "user-1",
                  email: "test@test.com",
                  name: "Test",
                },
              ];
            }
            return [];
          }),
        }),
      }),
    }));

    const response = await makeJsonRequest("/api/v1/auth/session", {
      cookie: "narvik_session=valid-token",
      method: "POST",
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    expect(decoded.hasUser).toBe(true);
    expect((decoded.user as Record<string, unknown>).email).toBe(
      "test@test.com"
    );
    expect(decoded.merchants).toBeDefined();
  });
});

describe("POST /api/v1/auth/google/native", () => {
  afterEach(() => {
    vi.clearAllMocks();
    mockJwtVerify.mockReset();
  });

  const validClaims = {
    sub: "google-sub-1",
    email: "owner@gmail.com",
    name: "Owner Google",
    aud: "web-client-id",
    iss: "https://accounts.google.com",
  };

  test("creates a user and returns a session for a valid id token", async () => {
    mockJwtVerify.mockResolvedValue({ payload: validClaims });
    mockSelect.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    });
    const insertedValues: Record<string, unknown>[] = [];
    mockInsert.mockReturnValue({
      values: vi.fn().mockImplementation((vals: Record<string, unknown>) => {
        insertedValues.push(vals);
        return {
          returning: vi.fn().mockResolvedValue([
            {
              id: vals.id,
              email: vals.email,
              name: vals.name,
              createdAt: vals.createdAt,
              updatedAt: vals.updatedAt,
            },
          ]),
        };
      }),
    });

    const response = await makeJsonRequest("/api/v1/auth/google/native", {
      body: { idToken: "valid.jwt.token" },
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    expect(decoded.sessionToken).toBe("session-token-123");
    expect((decoded.user as Record<string, unknown>).email).toBe(
      "owner@gmail.com"
    );
    expect(insertedValues[0].email).toBe("owner@gmail.com");
  });

  test("reuses the existing user when the email is already registered", async () => {
    mockJwtVerify.mockResolvedValue({ payload: validClaims });
    mockSelect.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([{ id: "user-existing" }]),
        }),
      }),
    });

    const response = await makeJsonRequest("/api/v1/auth/google/native", {
      body: { idToken: "valid.jwt.token" },
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    expect((decoded.user as Record<string, unknown>).id).toBe("user-existing");
  });

  test("returns 401 when the id token fails verification", async () => {
    mockJwtVerify.mockRejectedValue(new Error("signature verification failed"));

    const response = await makeJsonRequest("/api/v1/auth/google/native", {
      body: { idToken: "tampered.jwt.token" },
    });

    expect(response.status).toBe(401);
    expect(((await response.json()) as Record<string, unknown>).error).toBe(
      "Invalid Google ID token"
    );
  });

  test("returns 401 when the verified token has no email claim", async () => {
    mockJwtVerify.mockResolvedValue({ payload: { sub: "google-sub-1" } });

    const response = await makeJsonRequest("/api/v1/auth/google/native", {
      body: { idToken: "valid.jwt.token" },
    });

    expect(response.status).toBe(401);
    expect(((await response.json()) as Record<string, unknown>).error).toBe(
      "Invalid Google ID token"
    );
  });

  test("returns 400 when idToken is missing from the body", async () => {
    const response = await makeJsonRequest("/api/v1/auth/google/native", {
      body: {},
    });

    expect(response.status).toBe(422);
  });
});

describe("POST /api/v1/auth/logout", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test("returns success even without session", async () => {
    const response = await makeJsonRequest("/api/v1/auth/logout", {
      method: "POST",
    });

    expect(response.status).toBe(200);
    const decoded = (await response.json()) as Record<string, unknown>;
    expect(decoded.success).toBe(true);
  });
});
