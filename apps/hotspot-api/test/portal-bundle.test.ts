import { env, SELF } from "cloudflare:test";
import { afterAll, describe, expect, it } from "vitest";

import {
  type BundleFile,
  bundleVersion,
  collectBundleFiles,
  contentTypeFor,
  type PortalBundleDeps,
  portalBundleOutcome,
} from "../src/routes/portal-bundle";
import { ROUTER_FILES } from "../src/routes/portal-bundle/router-files.generated";
import { createTenantDb, WARMINDO_SEED } from "./db-fixture";

const BASE_URL = "https://test-bundle.example.com";
const KEY = "test-only-internal-key-do-not-use-in-production";
const SLUG = WARMINDO_SEED.slug;
const CODE = "abc123def456abc123def456abc123de";

const mkDeps = (over: Partial<PortalBundleDeps> = {}): PortalBundleDeps => ({
  bucket: env.SPA,
  db: createTenantDb([{ ...WARMINDO_SEED, scriptCode: CODE }]),
  internalKey: KEY,
  publicBaseUrl: BASE_URL,
  ...over,
});

const mkReq = (): Request =>
  new Request(`https://hotspot.hieka.id/api/v1/tenant/${SLUG}/portal-bundle`, {
    headers: { "x-internal-key": KEY },
  });

const cleanupKeys: string[] = [];

afterAll(async () => {
  for (const key of cleanupKeys) {
    await env.SPA.delete(key);
  }
});

const VERSION_PATTERN = /^[0-9a-f]{12}$/u;

describe("contentTypeFor", () => {
  it("memetakan ekstensi portal ke content type", () => {
    expect(contentTypeFor("login.html")).toBe("text/html");
    expect(contentTypeFor("assets/index-x.js")).toBe("text/javascript");
    expect(contentTypeFor("css/theme.css")).toBe("text/css");
    expect(contentTypeFor("favicon.ico")).toBe("image/x-icon");
  });

  it("manifest.json → application/json; tidak dikenal → octet-stream", () => {
    expect(contentTypeFor("manifest.json")).toBe("application/json");
    expect(contentTypeFor("asal.aneh")).toBe("application/octet-stream");
  });
});

describe("collectBundleFiles (generator native + fixture build router)", () => {
  const files: BundleFile[] = collectBundleFiles({ accent: "#0a7d33" });

  it("menggabungkan build router (login.html + assets) dan halaman native", () => {
    const paths = files.map((f) => f.path);
    expect(paths).toContain("login.html");
    expect(paths).toContain("css/theme.css");
    expect(
      paths.filter((p) => p.startsWith("assets/")).length
    ).toBeGreaterThanOrEqual(8);
    for (const page of [
      "alogin.html",
      "status.html",
      "error.html",
      "redirect.html",
      "logout.html",
    ]) {
      expect(paths).toContain(page);
    }
  });

  it("size konsisten dengan konten (byte length)", () => {
    for (const f of files) {
      expect(f.size).toBe(new TextEncoder().encode(f.content).byteLength);
    }
  });

  it("halaman native ber-branding + var RouterOS utuh; fixture login membawa capture HOTSPOT", () => {
    const byPath = new Map(files.map((f) => [f.path, f.content]));
    expect(byPath.get("alogin.html")).toContain("$(username)");
    expect(byPath.get("css/theme.css")).toContain("#0a7d33");
    expect(byPath.get("login.html")).toContain("window.HOTSPOT");
    for (const f of files) {
      expect(f.path).not.toMatch(/^\/|^\.\./u);
    }
  });
});

describe("bundleVersion (hash konten gabungan)", () => {
  it("deterministik, pendek (12 hex), dan berubah saat konten berubah", async () => {
    const files = collectBundleFiles({});
    const v1 = await bundleVersion(files);
    expect(v1).toMatch(VERSION_PATTERN);
    expect(await bundleVersion([...files])).toBe(v1);

    const mutated = files.map((f) =>
      f.path === "css/theme.css"
        ? { ...f, content: `${f.content}\n/* ubah */` }
        : f
    );
    expect(await bundleVersion(mutated)).not.toBe(v1);
  });
});

describe("portalBundleOutcome (route core POST /api/v1/tenant/:slug/portal-bundle)", () => {
  it("401 tanpa / salah internal key", async () => {
    const deps = mkDeps();
    const noKey = await portalBundleOutcome(
      deps,
      SLUG,
      new Request("https://x/y", { method: "POST" })
    );
    expect(noKey.status).toBe(401);
    const badKey = await portalBundleOutcome(
      deps,
      SLUG,
      new Request("https://x/y", {
        method: "POST",
        headers: { "x-internal-key": "ngawur" },
      })
    );
    expect(badKey.status).toBe(401);
  });

  it("404 slug tidak dikenal", async () => {
    const outcome = await portalBundleOutcome(mkDeps(), "warung-lain", mkReq());
    expect(outcome.status).toBe(404);
  });

  it("400 saat script_code tenant belum diisi", async () => {
    const outcome = await portalBundleOutcome(
      mkDeps({ db: createTenantDb([WARMINDO_SEED]) }),
      SLUG,
      mkReq()
    );
    expect(outcome.status).toBe(400);
    expect((outcome.body as { error: string }).error).toContain("script_code");
  });

  it("200 → { version, files, scriptUrl } + R2 terisi versioned + manifest + pointer current", async () => {
    const outcome = await portalBundleOutcome(mkDeps(), SLUG, mkReq());

    expect(outcome.status).toBe(200);
    const body = outcome.body as {
      version: string;
      files: string[];
      scriptUrl: string;
    };
    expect(body.version).toMatch(VERSION_PATTERN);
    expect(body.files).toContain("login.html");
    expect(body.files).toContain("css/theme.css");
    expect(body.scriptUrl).toBe(`https://hotspot.hieka.id/script/${CODE}`);

    const prefix = `portal/${SLUG}/v${body.version}`;
    const files = collectBundleFiles({ name: WARMINDO_SEED.name });
    for (const f of files) {
      cleanupKeys.push(`${prefix}/${f.path}`);
      const obj = await env.SPA.get(`${prefix}/${f.path}`);
      expect(obj).not.toBeNull();
      await expect(obj?.text()).resolves.toBe(f.content);
    }
    cleanupKeys.push(`${prefix}/manifest.json`, `portal/${SLUG}/current`);

    const manifestText = await (
      await env.SPA.get(`${prefix}/manifest.json`)
    )?.text();
    expect(manifestText).toBeDefined();
    const manifest = JSON.parse(manifestText ?? "{}") as {
      version: string;
      slug: string;
      files: { path: string; size: number; contentType: string }[];
    };
    expect(manifest.version).toBe(body.version);
    expect(manifest.slug).toBe(SLUG);
    expect(manifest.files.map((f) => f.path)).toEqual(files.map((f) => f.path));
    expect(
      manifest.files.find((f) => f.path === "login.html")?.contentType
    ).toBe("text/html");

    // pointer "version terkini" yang dibaca GET /script/:code
    const current = await env.SPA.get(`portal/${SLUG}/current`);
    await expect(current?.text()).resolves.toBe(body.version);
  });

  it("publish ulang konten sama → version sama (path immutable)", async () => {
    const deps = mkDeps();
    const first = (await portalBundleOutcome(deps, SLUG, mkReq())).body as {
      version: string;
    };
    const second = (await portalBundleOutcome(deps, SLUG, mkReq())).body as {
      version: string;
    };
    expect(second.version).toBe(first.version);
  });

  it("login.html di R2 = fixture router (bukan build on-demand)", async () => {
    const outcome = await portalBundleOutcome(mkDeps(), SLUG, mkReq());
    const { version } = outcome.body as { version: string };
    const login = await env.SPA.get(`portal/${SLUG}/v${version}/login.html`);
    await expect(login?.text()).resolves.toBe(ROUTER_FILES["login.html"] ?? "");
  });
});

describe("wiring SELF (worker asli)", () => {
  it("POST tanpa key → 401 dari route, bukan SPA fallback", async () => {
    const response = await SELF.fetch(
      `https://hotspot.hieka.id/api/v1/tenant/${SLUG}/portal-bundle`,
      { method: "POST" }
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toContain("json");
  });
});
