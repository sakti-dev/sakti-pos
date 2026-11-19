const TOKEN_KEY = "hotspot-admin:token";
const USER_KEY = "hotspot-admin:user";

export interface AdminUser {
  email: string;
  id: string;
  name: string;
}

export const getUser = (): AdminUser | null => {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as AdminUser;
  } catch {
    return null;
  }
};

const saveSession = (sessionToken: string, user: AdminUser): void => {
  localStorage.setItem(TOKEN_KEY, sessionToken);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
};

export const clearSession = (): void => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
};

const request = async <T>(
  path: string,
  init: RequestInit = {}
): Promise<{ status: number; body: T }> => {
  const token = localStorage.getItem(TOKEN_KEY) ?? "";
  const response = await fetch(`/admin/api${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  const text = await response.text();
  let body: T;
  try {
    body = JSON.parse(text) as T;
  } catch {
    body = { error: text } as T;
  }
  return { body, status: response.status };
};

export interface TenantView {
  name: string;
  scriptCode: string | null;
  scriptUrl: string | null;
  slug: string;
  status: string;
  templateId: string;
}

export type Knobs = Record<string, unknown>;

export const api = {
  async google(idToken: string): Promise<string | null> {
    const { body, status } = await request<{
      error?: string;
      sessionToken?: string;
      user?: AdminUser;
    }>("/auth/google", {
      body: JSON.stringify({ idToken }),
      method: "POST",
    });
    if (status !== 200 || !body.sessionToken || !body.user) {
      return (body as { error?: string }).error ?? "Login Google gagal";
    }
    saveSession(body.sessionToken, body.user);
    return null;
  },
  async getTenant(slug: string) {
    const { body, status } = await request<{
      config: Knobs | null;
      error?: string;
      tenant: TenantView;
    }>(`/tenants/${encodeURIComponent(slug)}`);
    return status === 200 ? body : null;
  },
  async listTenants(): Promise<{
    error?: string;
    status: number;
    tenants?: TenantView[];
  }> {
    const { body, status } = await request<{
      error?: string;
      tenants: TenantView[];
    }>("/tenants");
    return { error: body.error, status, tenants: body.tenants };
  },
  async login(email: string, password: string): Promise<string | null> {
    const { body, status } = await request<{
      error?: string;
      sessionToken?: string;
      user?: AdminUser;
    }>("/auth/login", {
      body: JSON.stringify({ email, password }),
      method: "POST",
    });
    if (status !== 200 || !body.sessionToken || !body.user) {
      return (body as { error?: string }).error ?? "Login gagal";
    }
    saveSession(body.sessionToken, body.user);
    return null;
  },
  async me(): Promise<boolean> {
    if (!localStorage.getItem(TOKEN_KEY)) {
      return false;
    }
    const { status } = await request("/me");
    // ONLY a verified 200 counts as authenticated — anything else (401
    // revoked, 500 misconfigured, network fail) must NOT reveal the
    // dashboard. Launch bug: the old code returned true on 500, so every
    // visitor landed straight on the dashboard without logging in.
    if (status !== 200) {
      clearSession();
      return false;
    }
    return true;
  },
  async publicConfig(): Promise<string> {
    const { body } = await request<{ googleClientId: string }>(
      "/public-config"
    );
    return body.googleClientId;
  },
  async register(
    email: string,
    name: string,
    password: string
  ): Promise<string | null> {
    const { body, status } = await request<{
      error?: string;
      sessionToken?: string;
      user?: AdminUser;
    }>("/auth/register", {
      body: JSON.stringify({ email, name, password }),
      method: "POST",
    });
    if (status !== 200 || !body.sessionToken || !body.user) {
      return (body as { error?: string }).error ?? "Registrasi gagal";
    }
    saveSession(body.sessionToken, body.user);
    return null;
  },
  async createTenant(params: {
    apiPassword?: string;
    knobs?: Knobs;
    name: string;
  }): Promise<{ error?: string; tenant?: TenantView }> {
    const { body, status } = await request<{
      error?: string;
      tenant: TenantView;
    }>("/tenants", {
      body: JSON.stringify(params),
      method: "POST",
    });
    return status === 201 ? { tenant: body.tenant } : { error: body.error };
  },
  async updateTenant(
    slug: string,
    knobs: Knobs
  ): Promise<{ error?: string; tenant?: TenantView }> {
    const { body, status } = await request<{
      error?: string;
      tenant: TenantView;
    }>(`/tenants/${encodeURIComponent(slug)}`, {
      body: JSON.stringify({ knobs }),
      method: "PATCH",
    });
    return status === 200 ? { tenant: body.tenant } : { error: body.error };
  },
};
