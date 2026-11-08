import { env } from "cloudflare:workers";
import { merchants, userMerchants, users } from "@sync-contract/api-schema";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { createLocalJWKSet, type JSONWebKeySet, jwtVerify } from "jose";
import { db } from "../db";
import { narvik } from "../lib/auth";
import {
  createBlankCookie,
  createSessionCookie,
  getSessionFromRequest,
} from "../lib/session";
import {
  BadRequestError,
  requireEmail,
  requireNonEmptyString,
} from "../lib/validation";
import {
  AuthLoginRequest,
  AuthRegisterRequest,
  GoogleNativeAuthRequest,
} from "./auth.model";

/**
 * Google's JWKS, fetched manually instead of via jose's createRemoteJWKSet:
 * the remote variant throws workerd "internal error" inside local dev
 * (its internal fetch is invisible when it fails). Explicit fetch keeps the
 * failure (if any) a plain inspectable error. Cached per isolate for an hour.
 */
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const JWKS_CACHE_MS = 3_600_000;
let jwksCache: {
  keySet: ReturnType<typeof createLocalJWKSet>;
  fetchedAt: number;
} | null = null;

async function googleJwks() {
  if (jwksCache && Date.now() - jwksCache.fetchedAt < JWKS_CACHE_MS) {
    return jwksCache.keySet;
  }
  const response = await fetch(GOOGLE_JWKS_URL);
  if (!response.ok) {
    throw new Error(`Google JWKS fetch failed: HTTP ${response.status}`);
  }
  const keySet = createLocalJWKSet((await response.json()) as JSONWebKeySet);
  jwksCache = { keySet, fetchedAt: Date.now() };
  return keySet;
}

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_HASH_LENGTH = 256;
const PBKDF2_ALGORITHM = "SHA-256";
const DUMMY_SALT = "0000000000000000";
const DUMMY_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000000";

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const keyMaterial = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: PBKDF2_ALGORITHM,
    },
    key,
    PBKDF2_HASH_LENGTH
  );
  const hashArray = Array.from(new Uint8Array(keyMaterial));
  const saltHex = Array.from(salt)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const hashHex = hashArray
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${saltHex}:${hashHex}`;
}

async function verifyPassword(
  hash: string,
  password: string
): Promise<boolean> {
  const [saltHex, hashHex] = hash.split(":");
  const saltBytes = saltHex.match(/.{1,2}/g);
  if (!saltBytes) {
    return false;
  }
  const salt = new Uint8Array(
    saltBytes.map((byte) => Number.parseInt(byte, 16))
  );
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const keyMaterial = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: PBKDF2_ALGORITHM,
    },
    key,
    PBKDF2_HASH_LENGTH
  );
  const computed = Array.from(new Uint8Array(keyMaterial))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return computed === hashHex;
}

function setCookies(
  set: { headers: Record<string, unknown> },
  cookies: string[]
) {
  set.headers["Set-Cookie"] = cookies;
}

export const authRoutes = new Elysia({ prefix: "/api/v1/auth" })
  .post(
    "/register",
    {
      body: AuthRegisterRequest,
    },
    async ({ body, set }) => {
      let email: string;
      let password: string;
      let name: string;
      try {
        email = requireEmail(body.email);
        password = requireNonEmptyString(body.password, "password", {
          minLength: 8,
        });
        name = requireNonEmptyString(body.name, "name", {
          minLength: 1,
          maxLength: 100,
        });
      } catch (error) {
        if (error instanceof BadRequestError) {
          set.status = error.status;
          return { error: error.message };
        }
        throw error;
      }

      const existing = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (existing.length > 0) {
        set.status = 409;
        return { error: "Email already registered" };
      }

      const passwordHash = await hashPassword(password);

      const now = new Date().toISOString();
      const [user] = await db
        .insert(users)
        .values({
          email,
          name,
          passwordHash,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const { token } = await narvik.createSession(user.id);
      setCookies(set, [createSessionCookie(token)]);

      return {
        sessionToken: token,
        user: { id: user.id, email: user.email, name: user.name },
      };
    }
  )
  .post(
    "/login",
    {
      body: AuthLoginRequest,
    },
    async ({ body, set }) => {
      let email: string;
      let password: string;
      try {
        email = requireEmail(body.email);
        password = requireNonEmptyString(body.password, "password");
      } catch (error) {
        if (error instanceof BadRequestError) {
          set.status = error.status;
          return { error: error.message };
        }
        throw error;
      }

      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (!user?.passwordHash) {
        await verifyPassword(`${DUMMY_SALT}:${DUMMY_HASH}`, password);
        set.status = 401;
        return { error: "Invalid email or password" };
      }

      const valid = await verifyPassword(user.passwordHash, password);
      if (!valid) {
        set.status = 401;
        return { error: "Invalid email or password" };
      }

      const { token } = await narvik.createSession(user.id);
      setCookies(set, [createSessionCookie(token)]);

      return {
        sessionToken: token,
        user: { id: user.id, email: user.email, name: user.name },
      };
    }
  )
  .post("/logout", {}, async ({ request, set }) => {
    const session = await getSessionFromRequest(request);
    if (session) {
      await narvik.invalidateSession(session.id);
    }
    setCookies(set, [createBlankCookie()]);
    return { success: true };
  })
  .post("/session", {}, async ({ request }) => {
    const session = await getSessionFromRequest(request);
    if (!session) {
      return { hasUser: false, merchants: [], user: undefined };
    }

    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
      })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    const merchantRows = await db
      .select({
        merchantId: userMerchants.merchantId,
        name: merchants.name,
        role: userMerchants.role,
      })
      .from(userMerchants)
      .innerJoin(merchants, eq(merchants.id, userMerchants.merchantId))
      .where(eq(userMerchants.userId, session.userId));

    return {
      hasUser: user != null,
      merchants: merchantRows.map((row) => ({
        merchantId: row.merchantId,
        name: row.name,
        role: row.role,
      })),
      user: user
        ? { id: user.id, email: user.email, name: user.name }
        : undefined,
    };
  })
  .post(
    "/google/native",
    {
      body: GoogleNativeAuthRequest,
    },
    async ({ body, set }) => {
      let googleEmail: string;
      let googleName: string;
      try {
        const { payload } = await jwtVerify(body.idToken, await googleJwks(), {
          issuer: ["https://accounts.google.com", "accounts.google.com"],
          audience: env.GOOGLE_CLIENT_ID,
        });
        const claimEmail = payload.email;
        if (
          typeof claimEmail !== "string" ||
          payload.email_verified === false
        ) {
          throw new Error("missing or unverified email claim");
        }
        googleEmail = claimEmail;
        googleName =
          typeof payload.name === "string" && payload.name.length > 0
            ? payload.name
            : googleEmail.split("@")[0];
      } catch (error) {
        let claims: Record<string, unknown> = {};
        try {
          claims = JSON.parse(
            atob(
              body.idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")
            )
          );
        } catch {
          // undecodable token — claims stay empty
        }
        console.log(
          JSON.stringify({
            lvl: "info",
            origin: "API",
            msg: "google_native_verify_failed",
            reason: error instanceof Error ? error.message : String(error),
            tokenAud: claims.aud,
            tokenIss: claims.iss,
            tokenExp: claims.exp,
            tokenEmail: claims.email,
            expectedAud: env.GOOGLE_CLIENT_ID,
          })
        );
        set.status = 401;
        return { error: "Invalid Google ID token" };
      }

      const existing = await db
        .select()
        .from(users)
        .where(eq(users.email, googleEmail))
        .limit(1);

      let userId: string;
      if (existing.length > 0) {
        userId = existing[0].id;
      } else {
        const now = new Date().toISOString();
        const [newUser] = await db
          .insert(users)
          .values({
            email: googleEmail,
            name: googleName,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        userId = newUser.id;
      }

      const { token } = await narvik.createSession(userId);
      return {
        sessionToken: token,
        user: { id: userId, email: googleEmail, name: googleName },
      };
    }
  );
