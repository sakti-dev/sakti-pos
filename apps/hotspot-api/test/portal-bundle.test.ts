import { env, SELF } from "cloudflare:test";
import { strToU8, zipSync } from "fflate";
import { afterAll, describe, expect, it } from "vitest";

import {
  type BundleFile,
  bundleVersion,
  collectBundleFiles,
  contentTypeFor,
  type TemplatePublishDeps,
  templatePublishOutcome,
} from "../src/routes/portal-bundle";

const KEY = "test-only-internal-key-do-not-use-in-production";
const TEMPLATE = "studio";
const VERSION_PATTERN = /^[0-9a-f]{12}$/u;

const BAD_PATH_PATTERN = /path tidak diizinkan/;

const NO_LOGIN_PATTERN = /login.html wajib ada/;

/** Stand-in router build — same contract as dist/router (login.html + assets). */
const ROUTER_BUILD = {
  "assets/app-1a2b3c.js": strToU8("console.log('portal');"),
  "assets/vendor-9d8e7f.js": strToU8("export {};"),
  "login.html": strToU8(
    '<!doctype html><html lang="id"><head><title>Portal</title><link rel="stylesheet" href="branding.css"></head><body></body></html>'
  ),
};

const zipBody = (files: Zippable): Uint8Array => zipSync(files, { level: 6 });

const mkDeps = (
  over: Partial<TemplatePublishDeps> = {}
): TemplatePublishDeps => ({
  bucket: env.SPA,
  internalKey: KEY,
  ...over,
});

const mkRequest = (body: BodyInit): Request =>
  new Request(
    `https://hotspot.hieka.id/api/v1/portal-template/${TEMPLATE}/publish`,
    {
      body,
      headers: {
        "content-type": "application/zip",
        "x-internal-key": KEY,
      },
      method: "POST",
    }
  );

const cleanupKeys: string[] = [];

afterAll(async () => {
  for (const key of cleanupKeys) {
    await env.SPA.delete(key);
  }
});

describe("contentTypeFor", () => {
  it("memetakan ekstensi portal ke content type", () => {
    expect(contentTypeFor("login.html")).toBe("text/html");
    expect(contentTypeFor("assets/app.js")).toBe("text/javascript");
    expect(contentTypeFor("css/theme.css")).toBe("text/css");
    expect(contentTypeFor("favicon.ico")).toBe("image/x-icon");
    expect(contentTypeFor("manifest.json")).toBe("application/json");
    expect(contentTypeFor("asal.exe")).toBe("application/octet-stream");
  });
});

describe("collectBundleFiles (zip upload → merged bundle)", () => {
  const files: BundleFile[] = collectBundleFiles({
    zip: zipBody(ROUTER_BUILD),
  });

  it("menggabungkan isi zip dengan halaman native yang digenerate", () => {
    const paths = files.map((f) => f.path);

    expect(paths).toContain("login.html");
    expect(paths).toContain("assets/app-1a2b3c.js");
    for (const page of [
      "alogin.html",
      "status.html",
      "error.html",
      "redirect.html",
      "logout.html",
      "css/theme.css",
    ]) {
      expect(paths).toContain(page);
    }
  });

  it("size konsisten dengan konten (byte length)", () => {
    for (const file of files) {
      expect(file.size).toBe(new TextEncoder().encode(file.content).byteLength);
    }
  });

  it("menolak path berbahaya dan zip tanpa login.html", () => {
    expect(() =>
      collectBundleFiles({ zip: zipSync({ "../evil.js": strToU8("x") }) })
    ).toThrow(BAD_PATH_PATTERN);
    expect(() =>
      collectBundleFiles({
        zip: zipSync({ "assets/only.js": strToU8("x") }),
      })
    ).toThrow(NO_LOGIN_PATTERN);
  });

  it("branding TIDAK di-bake — file shared tetap tenant-agnostic", () => {
    const alogin = files.find((f) => f.path === "alogin.html");
    expect(alogin?.content).not.toContain("Warmindo");
  });
});

describe("bundleVersion (hash konten gabungan)", () => {
  it("deterministik, 12 hex, berubah saat konten berubah", () => {
    const files = collectBundleFiles({ zip: zipBody(ROUTER_BUILD) });
    const v1 = bundleVersion(files);
    expect(v1).toMatch(VERSION_PATTERN);
    expect(bundleVersion([...files])).toBe(v1);

    const mutated = files.map((file) =>
      file.path === "css/theme.css"
        ? { ...file, content: `${file.content}\n/* ubah */` }
        : file
    );
    expect(bundleVersion(mutated)).not.toBe(v1);
  });
});

describe("templatePublishOutcome (route core POST /portal-template/:id/publish)", () => {
  it("401 tanpa / dengan internal key salah", async () => {
    const noKey = await templatePublishOutcome(
      mkDeps({ internalKey: "" }),
      TEMPLATE,
      mkRequest(zipBody(ROUTER_BUILD))
    );
    expect(noKey.status).toBe(401);

    const badKey = await templatePublishOutcome(
      mkDeps({ internalKey: "ngawur" }),
      TEMPLATE,
      new Request("https://x/y", { method: "POST" })
    );
    expect(badKey.status).toBe(401);
  });

  it("400 untuk zip tidak valid (tanpa login.html)", async () => {
    const outcome = await templatePublishOutcome(
      mkDeps(),
      TEMPLATE,
      mkRequest(zipSync({ "assets/only.js": strToU8("x") }))
    );
    expect(outcome.status).toBe(400);
  });

  it("200 → immutable versioned R2 write + manifest + pointer current", async () => {
    const outcome = await templatePublishOutcome(
      mkDeps(),
      TEMPLATE,
      mkRequest(zipBody(ROUTER_BUILD))
    );

    expect(outcome.status).toBe(200);
    const body = outcome.body as { files: string[]; version: string };
    expect(body.version).toMatch(VERSION_PATTERN);
    expect(body.files).toContain("login.html");

    const prefix = `portal-templates/${TEMPLATE}/v${body.version}`;
    for (const path of body.files) {
      cleanupKeys.push(`${prefix}/${path}`);
      const obj = await env.SPA.get(`${prefix}/${path}`);
      expect(obj).not.toBeNull();
    }
    cleanupKeys.push(
      `${prefix}/manifest.json`,
      `portal-templates/${TEMPLATE}/current`
    );

    const manifestText = await (
      await env.SPA.get(`${prefix}/manifest.json`)
    )?.text();
    expect(manifestText).toBeDefined();
    const manifest = JSON.parse(manifestText ?? "{}") as {
      files: { contentType: string; path: string }[];
      templateId: string;
      version: string;
    };
    expect(manifest.version).toBe(body.version);
    expect(manifest.templateId).toBe(TEMPLATE);
    expect(manifest.files.map((f) => f.path)).toEqual(body.files);

    // pointer "current" — satu-satunya key mutable, dibaca /script/:code
    const current = await env.SPA.get(`portal-templates/${TEMPLATE}/current`);
    await expect(current?.text()).resolves.toBe(body.version);
  });

  it("publish ulang konten sama → version sama (path immutable)", async () => {
    const first = (await templatePublishOutcome(
      mkDeps(),
      TEMPLATE,
      mkRequest(zipBody(ROUTER_BUILD))
    )) as { body: { version: string } };
    const second = (await templatePublishOutcome(
      mkDeps(),
      TEMPLATE,
      mkRequest(zipBody(ROUTER_BUILD))
    )) as { body: { version: string } };
    expect(second.body.version).toBe(first.body.version);
  });
});

describe("wiring SELF (worker asli)", () => {
  it("POST tanpa key → 401 dari route, bukan SPA fallback", async () => {
    const response = await SELF.fetch(
      `https://hotspot.hieka.id/api/v1/portal-template/${TEMPLATE}/publish`,
      { method: "POST" }
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toContain("json");
  });
});
