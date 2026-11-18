import { describe, expect, it } from "vitest";

import type { Db } from "../src/db/client";
import {
  newScriptCode,
  type PortalScriptDeps,
  SCRIPT_CODE_LENGTH,
  scriptDownloadOutcome,
  type TemplateManifest,
  tenantBrandingOutcome,
  tenantConfigOutcome,
} from "../src/routes/script-code";
import { createTenantDb, WARMINDO_SEED } from "./db-fixture";

const CODE_PATTERN = /^[0-9a-f]{32}$/u;
const HOTSPOT_VAR_PATTERN = /\$\(/u;

describe("newScriptCode (bearer capability untuk GET /script/:code)", () => {
  it("menghasilkan uuid v7 tanpa strip — opaque, unguessable", () => {
    const code = newScriptCode();

    expect(code).toMatch(CODE_PATTERN);
    expect(code).toHaveLength(SCRIPT_CODE_LENGTH);
    // uuid v7 → version nibble '7'
    expect(code[12]).toBe("7");
  });

  it("tidak pernah menghasilkan kode yang sama", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i += 1) {
      seen.add(newScriptCode());
    }
    expect(seen.size).toBe(100);
  });
});

/** Minimal in-memory R2 stub — only the reads the route cores issue. */
const mkBucket = (objects: Record<string, string>) => {
  const store = new Map(Object.entries(objects));
  return {
    get: (key: string) => {
      const value = store.get(key);
      return Promise.resolve(
        value == null ? null : { text: async () => value }
      );
    },
  };
};

const CODE = "abc123def456abc123def456abc123de";
const BASE_URL = "https://test-bundle.example.com";
const TEMPLATE = "studio";
const VERSION = "0123456789ab";

const MANIFEST: TemplateManifest = {
  files: [
    { contentType: "text/html", path: "login.html", size: 1024 },
    { contentType: "text/css", path: "css/theme.css", size: 2048 },
    { contentType: "text/html", path: "status.html", size: 4096 },
  ],
  templateId: TEMPLATE,
  version: VERSION,
};

const mkDeps = (
  over: { bucket?: ReturnType<typeof mkBucket>; db?: Db } = {}
): PortalScriptDeps => ({
  bucket: (over.bucket ?? mkBucket({})) as PortalScriptDeps["bucket"],
  db: over.db ?? createTenantDb([{ ...WARMINDO_SEED, scriptCode: CODE }]),
  publicBaseUrl: BASE_URL,
});

describe("scriptDownloadOutcome (GET /script/:code)", () => {
  it("404 untuk kode tidak dikenal", async () => {
    const outcome = await scriptDownloadOutcome(mkDeps(), "ngawur");
    expect(outcome.status).toBe(404);
  });

  it("404 saat tenant ada tapi template belum di-publish", async () => {
    const outcome = await scriptDownloadOutcome(mkDeps(), CODE);
    expect(outcome.status).toBe(404);
  });

  it("200 → .rsc berisi 3 keluarga URL + header download", async () => {
    const bucket = mkBucket({
      [`portal-templates/${TEMPLATE}/current`]: VERSION,
      [`portal-templates/${TEMPLATE}/v${VERSION}/manifest.json`]:
        JSON.stringify(MANIFEST),
    });
    const outcome = await scriptDownloadOutcome(mkDeps({ bucket }), CODE);

    expect(outcome.status).toBe(200);
    expect(outcome.headers["content-type"]).toContain("text/plain");
    expect(outcome.headers["content-disposition"]).toContain(
      `onboarding-${WARMINDO_SEED.slug}-v${VERSION}.rsc`
    );

    // statis: URL immutable tenant-agnostic (cache berbagi lintas warung),
    // diverifikasi ukuran pasca-fetch karena kontennya immutabel
    for (const file of MANIFEST.files) {
      expect(outcome.body).toContain(
        `${BASE_URL}/portal-file/${TEMPLATE}/${VERSION}/${file.path}`
      );
      expect(outcome.body).toContain(`dst-path="flash/hotspot/${file.path}"`);
      expect(outcome.body).toContain("on-error=");
      expect(outcome.body).toContain(String(file.size));
    }
    // dinamis: branding per-tenant — hanya existence-check (ukurannya bisa berubah)
    expect(outcome.body).toContain(
      `${BASE_URL}/portal-data/${CODE}/config.json`
    );
    expect(outcome.body).toContain(
      `${BASE_URL}/portal-data/${CODE}/branding.css`
    );
    // var RouterOS hotspot tidak boleh bocor ke .rsc (ini update script,
    // bukan template portal yang di-substitute router)
    expect(outcome.body).not.toMatch(HOTSPOT_VAR_PATTERN);
    // satu script: onboarding sections ada di body yang sama
    expect(outcome.body).toContain("# [0] pre-flight");
    expect(outcome.body).toContain("# [12] portal");
    expect(outcome.body).toContain(
      `/system identity set name="${WARMINDO_SEED.name}"`
    );
  });

  it("404 saat pointer current template hilang tapi manifest ada", async () => {
    const bucket = mkBucket({
      [`portal-templates/${TEMPLATE}/v${VERSION}/manifest.json`]:
        JSON.stringify(MANIFEST),
    });
    const outcome = await scriptDownloadOutcome(mkDeps({ bucket }), CODE);
    expect(outcome.status).toBe(404);
  });
});

describe("scriptDownloadOutcome (determinisme — audit trail)", () => {
  it("render ulang konten sama → byte-identik", async () => {
    const bucket = mkBucket({
      [`portal-templates/${TEMPLATE}/current`]: VERSION,
      [`portal-templates/${TEMPLATE}/v${VERSION}/manifest.json`]:
        JSON.stringify(MANIFEST),
    });
    const a = await scriptDownloadOutcome(mkDeps({ bucket }), CODE);
    const b = await scriptDownloadOutcome(mkDeps({ bucket }), CODE);
    expect(a.status).toBe(200);
    expect(a.body).toBe(b.body);
    expect(a.body).toContain(`# portal onboarding — ${WARMINDO_SEED.name}`);
    expect(a.body).toContain(`# version: ${VERSION}`);
  });
});

describe("tenantConfigOutcome (GET /portal-data/:code/config.json)", () => {
  it("200 → JSON {name, slug} + cache pendek", async () => {
    const outcome = await tenantConfigOutcome(mkDeps(), CODE);
    expect(outcome.status).toBe(200);
    const parsed = JSON.parse(outcome.body) as { name: string; slug: string };
    expect(parsed.name).toBe(WARMINDO_SEED.name);
    expect(parsed.slug).toBe(WARMINDO_SEED.slug);
    expect(outcome.headers["content-type"]).toContain("application/json");
    expect(outcome.headers["cache-control"]).toContain("max-age=300");
  });

  it("404 untuk kode tidak dikenal", async () => {
    const outcome = await tenantConfigOutcome(mkDeps(), "ngawur");
    expect(outcome.status).toBe(404);
  });
});

describe("tenantBrandingOutcome (GET /portal-data/:code/branding.css)", () => {
  it("200 → css override dengan accent dari branding tenant", async () => {
    const deps = mkDeps({
      db: createTenantDb([
        {
          ...WARMINDO_SEED,
          branding: { accent: "#0a7d33" },
          scriptCode: CODE,
        },
      ]),
    });
    const outcome = await tenantBrandingOutcome(deps, CODE);
    expect(outcome.status).toBe(200);
    expect(outcome.headers["content-type"]).toContain("text/css");
    expect(outcome.body).toContain("#0a7d33");
  });

  it("tanpa branding → css default tetap ter-serve", async () => {
    const outcome = await tenantBrandingOutcome(mkDeps(), CODE);
    expect(outcome.status).toBe(200);
    expect(outcome.body).toContain(":root");
  });

  it("404 untuk kode tidak dikenal", async () => {
    const outcome = await tenantBrandingOutcome(mkDeps(), "ngawur");
    expect(outcome.status).toBe(404);
  });
});
