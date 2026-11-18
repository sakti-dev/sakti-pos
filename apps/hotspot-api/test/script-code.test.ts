import { describe, expect, it } from "vitest";

import type { Db } from "../src/db/client";
import {
  newScriptCode,
  type PortalScriptDeps,
  type RscManifest,
  renderPortalUpdateRsc,
  SCRIPT_CODE_LENGTH,
  scriptDownloadOutcome,
} from "../src/routes/script-code";
import { createTenantDb, WARMINDO_SEED } from "./db-fixture";

const CODE_PATTERN = /^[0-9a-f]{32}$/u;

const HOTSPOT_VAR = /\$\(/u;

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

/** Minimal in-memory R2 stub — only the reads the route core issues. */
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

const MANIFEST: RscManifest = {
  files: [
    { contentType: "text/html", path: "login.html", size: 1024 },
    { contentType: "text/css", path: "css/theme.css", size: 2048 },
    { contentType: "text/html", path: "status.html", size: 4096 },
  ],
  slug: WARMINDO_SEED.slug,
  version: "0123456789ab",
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

  it("404 saat tenant ada tapi portal belum di-publish", async () => {
    const outcome = await scriptDownloadOutcome(mkDeps(), CODE);
    expect(outcome.status).toBe(404);
  });

  it("200 → .rsc berisi fetch per file + on-error + header download", async () => {
    const bucket = mkBucket({
      [`portal/${WARMINDO_SEED.slug}/current`]: MANIFEST.version,
      [`portal/${WARMINDO_SEED.slug}/v${MANIFEST.version}/manifest.json`]:
        JSON.stringify(MANIFEST),
    });
    const outcome = await scriptDownloadOutcome(mkDeps({ bucket }), CODE);

    expect(outcome.status).toBe(200);
    expect(outcome.headers["content-type"]).toContain("text/plain");
    expect(outcome.headers["content-disposition"]).toContain(
      `portal-${WARMINDO_SEED.slug}-v${MANIFEST.version}.rsc`
    );

    for (const file of MANIFEST.files) {
      expect(outcome.body).toContain(
        `${BASE_URL}/portal/${WARMINDO_SEED.slug}/v${MANIFEST.version}/${file.path}`
      );
      expect(outcome.body).toContain(`dst-path="flash/hotspot/${file.path}"`);
      expect(outcome.body).toContain("on-error=");
      // verifikasi ukuran pasca-fetch (bandingkan dengan manifest)
      expect(outcome.body).toContain(String(file.size));
    }
    // var RouterOS hotspot tidak boleh bocor ke .rsc (ini update script,
    // bukan template portal yang di-substitute router)
    expect(outcome.body).not.toMatch(HOTSPOT_VAR);
  });

  it("404 saat pointer current hilang tapi manifest ada", async () => {
    const bucket = mkBucket({
      [`portal/${WARMINDO_SEED.slug}/v${MANIFEST.version}/manifest.json`]:
        JSON.stringify(MANIFEST),
    });
    const outcome = await scriptDownloadOutcome(mkDeps({ bucket }), CODE);
    expect(outcome.status).toBe(404);
  });
});

describe("renderPortalUpdateRsc (pure renderer — phase E layering point)", () => {
  it("deterministik dan berlabel audit yang jelas", () => {
    const render = () =>
      renderPortalUpdateRsc({
        baseUrl: BASE_URL,
        manifest: MANIFEST,
        slug: WARMINDO_SEED.slug,
        version: MANIFEST.version,
      });
    expect(render()).toBe(render());
    expect(render()).toContain(`# portal update — ${WARMINDO_SEED.slug}`);
    expect(render()).toContain(`# version: ${MANIFEST.version}`);
  });
});
