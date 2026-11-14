/**
 * MikroTik RouterOS 7 REST API client (official first-party API).
 * Transport = plain `fetch` over the Tunnel.id HTTP forwarding — workers-native,
 * no raw sockets needed (replaces the hand-rolled binary protocol, see plan
 * Task 2/3 done-notes for why we switched).
 *
 * REST docs: https://help.mikrotik.com/docs/display/ROS/REST+API
 * Router-side prerequisites: `www` service enabled + API user with
 * read/write/api/rest policy, port exposed via Tunnel.id.
 */

export interface HotspotUserSpec {
  /** e.g. "60m" */
  limitUptime: string;
  name: string;
  password: string;
  profile: string;
}

export interface MikroTikRecord {
  ".id": string;
  name: string;
  [key: string]: unknown;
}

export interface MikroTikRestConfig {
  /** tunnel URL forwarding to the router's `www` service, e.g. http://id-x.tunnel.id:8080 */
  baseUrl: string;
  /** injectable for tests; defaults to global fetch */
  fetchImpl?: typeof fetch;
  password: string;
  /** per-request timeout, default 10 s */
  timeoutMs?: number;
  user: string;
}

export interface MikroTikClient {
  close: () => Promise<void>;
  /** Create a hotspot user. Throws MikroTikError (status 400) on duplicate name. */
  createUser: (spec: HotspotUserSpec) => Promise<MikroTikRecord>;
  /** Find a hotspot user by exact name; null when absent. */
  findUser: (name: string) => Promise<MikroTikRecord | null>;
  /** Update an existing user by its `.id`. */
  setUser: (id: string, spec: HotspotUserSpec) => Promise<void>;
  /** Idempotent: create the user, or overwrite the existing one. */
  upsertUser: (spec: HotspotUserSpec) => Promise<void>;
}

export class MikroTikError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "MikroTikError";
    this.status = status;
  }
}

const TRAILING_SLASHES = /\/+$/u;

export const createMikroTik = (config: MikroTikRestConfig): MikroTikClient => {
  const baseUrl = config.baseUrl.replace(TRAILING_SLASHES, "");
  const auth = `Basic ${btoa(`${config.user}:${config.password}`)}`;
  const timeoutMs = config.timeoutMs ?? 10_000;
  const fetchImpl = config.fetchImpl ?? fetch;

  const request = async (
    method: "GET" | "PUT" | "PATCH",
    path: string,
    body?: unknown
  ): Promise<unknown> => {
    const signal = AbortSignal.timeout(timeoutMs);
    const init: RequestInit = {
      headers: {
        accept: "application/json",
        authorization: auth,
      },
      method,
      signal,
    };
    if (body !== undefined) {
      init.headers = {
        ...init.headers,
        "content-type": "application/json",
      };
      init.body = JSON.stringify(body);
    }
    let response: Response;
    try {
      response = await fetchImpl(
        `${baseUrl}/rest/ip/hotspot/user${path}`,
        init
      );
    } catch (error) {
      if (signal.aborted) {
        throw new MikroTikError(
          `${method} ${path} timed out after ${timeoutMs} ms`,
          0
        );
      }
      throw new MikroTikError(`${method} ${path} failed: ${String(error)}`, 0);
    }

    if (response.status === 401) {
      throw new MikroTikError("router rejected credentials", 401);
    }
    const text = await response.text();
    const parsed: unknown = text ? JSON.parse(text) : null;
    if (!response.ok) {
      const detail = parsed as { message?: string; detail?: string } | null;
      const message =
        detail?.message ?? detail?.detail ?? `HTTP ${response.status}`;
      throw new MikroTikError(message, response.status);
    }
    return parsed;
  };

  const findUser = async (name: string): Promise<MikroTikRecord | null> => {
    const rows = (await request("GET", `?name=${encodeURIComponent(name)}`)) as
      | MikroTikRecord[]
      | null;
    return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  };

  // RouterOS 7.25+/7.26 REST semantics (manual.mikrotik.com → REST API):
  // PUT to the menu = create (201 + record); PATCH to a record = change;
  // POST is reserved for console commands (POST to a menu = "no such command").
  const createUser = async (spec: HotspotUserSpec): Promise<MikroTikRecord> =>
    (await request("PUT", "", {
      "limit-uptime": spec.limitUptime,
      name: spec.name,
      password: spec.password,
      profile: spec.profile,
    })) as MikroTikRecord;

  const setUser = async (id: string, spec: HotspotUserSpec): Promise<void> => {
    await request("PATCH", `/${encodeURIComponent(id)}`, {
      "limit-uptime": spec.limitUptime,
      name: spec.name,
      password: spec.password,
      profile: spec.profile,
    });
  };

  const client: MikroTikClient = {
    close: async () => {
      // REST is stateless — nothing to release.
    },
    createUser,
    findUser,
    setUser,
    upsertUser: async (spec: HotspotUserSpec) => {
      const existing = await findUser(spec.name).catch(() => null);
      if (existing) {
        await setUser(existing[".id"], spec);
        return;
      }
      await createUser(spec);
    },
  };

  return client;
};
