import { createHash } from "node:crypto";

import { unzipSync } from "fflate";

import {
  type PortalBranding,
  renderAlogin,
  renderError,
  renderLogout,
  renderRedirect,
  renderStatus,
} from "../../../scripts/generate-portal/pages";
import { renderThemeCss } from "../../../scripts/generate-portal/theme";

/**
 * Template publish (design §9): the uploaded zip (router SPA build —
 * login.html + assets) is merged with the worker-generated themed native
 * pages into a versioned, immutable R2 bundle SHARED by every tenant on this
 * template. R2 is STORAGE; the worker serves the files (/portal-file/*) and
 * the router fetches them itself via /script/:code.
 *
 * Zip contract (hard gate, before any R2 write):
 *   - login.html at the root — required
 *   - assets/* + root-level files — allowed
 *   - absolute paths, "..", empty segments — rejected
 *   - total ≤ 2 MB
 */

export interface BundleFile {
  content: string;
  path: string;
  size: number;
}

/** Structural R2 subset the route core uses (keeps tests honest + light). */
interface BundleBucket {
  put(
    key: string,
    value: string,
    opts?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
}

export interface TemplatePublishDeps {
  bucket: BundleBucket;
  internalKey: string;
}

export interface TemplatePublishOutcome {
  body: unknown;
  status: number;
}

const MAX_TOTAL_BYTES = 2_000_000;
const NATIVE_PAGES: [string, (branding: PortalBranding) => string][] = [
  ["alogin.html", renderAlogin],
  ["status.html", renderStatus],
  ["error.html", renderError],
  ["redirect.html", renderRedirect],
  ["logout.html", renderLogout],
];

export const contentTypeFor = (path: string): string => {
  if (path.endsWith(".html")) {
    return "text/html";
  }
  if (path.endsWith(".js")) {
    return "text/javascript";
  }
  if (path.endsWith(".css")) {
    return "text/css";
  }
  if (path.endsWith(".ico")) {
    return "image/x-icon";
  }
  if (path.endsWith(".json")) {
    return "application/json";
  }
  return "application/octet-stream";
};

const safePath = (path: string): boolean =>
  !(path.startsWith("/") || path.split("/").includes("..")) &&
  path.split("/").every((part) => part.length > 0) &&
  (path.startsWith("assets/") || !path.includes("/") || path === "robots.txt");

/**
 * Zip entries (router SPA build) merged with the themed native pages.
 * Deterministic order (sorted by path) → deterministic bundle version.
 * Branding is NOT baked here — shared files stay tenant-agnostic; each
 * tenant's name/accent is served per-request by /portal-data/:code/*.
 */
export const collectBundleFiles = (input: {
  zip: Uint8Array;
}): BundleFile[] => {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const entries = unzipSync(input.zip);
  const fromZip: BundleFile[] = [];
  let total = 0;
  for (const [path, bytes] of Object.entries(entries)) {
    if (path.endsWith("/")) {
      continue; // directory entry
    }
    if (!safePath(path)) {
      throw new Error(`zip: path tidak diizinkan: ${path}`);
    }
    total += bytes.byteLength;
    const content = decoder.decode(bytes);
    fromZip.push({ content, path, size: encoder.encode(content).byteLength });
  }
  if (!fromZip.some((file) => file.path === "login.html")) {
    throw new Error("zip: login.html wajib ada di root");
  }
  if (total > MAX_TOTAL_BYTES) {
    throw new Error(
      `zip: total ${total} byte melebihi batas ${MAX_TOTAL_BYTES}`
    );
  }

  const branding: PortalBranding = { name: "" };
  const native = [
    ...NATIVE_PAGES.map(([path, render]) => {
      const content = render(branding);
      return { content, path, size: encoder.encode(content).byteLength };
    }),
    (() => {
      const content = renderThemeCss(branding);
      return {
        content,
        path: "css/theme.css",
        size: encoder.encode(content).byteLength,
      };
    })(),
  ];
  return [...fromZip, ...native].sort((a, b) => a.path.localeCompare(b.path));
};

/** Short content hash — identical content ⇒ identical version (immutable). */
export const bundleVersion = (files: BundleFile[]): string => {
  const digest = createHash("sha256");
  for (const file of files) {
    digest.update(file.path);
    digest.update("\0");
    digest.update(file.content);
    digest.update("\0");
  }
  return digest.digest("hex").slice(0, 12);
};

/**
 * POST /api/v1/portal-template/:template/publish — assemble + write the
 * shared template bundle. Tenant-agnostic: branding lives in each tenant's
 * branding.css/config.json (served per-request by /portal-data/:code/*), NOT
 * baked into the shared files.
 */
export const templatePublishOutcome = async (
  deps: TemplatePublishDeps,
  templateId: string,
  request: Request
): Promise<TemplatePublishOutcome> => {
  if (
    !deps.internalKey ||
    request.headers.get("x-internal-key") !== deps.internalKey
  ) {
    return { body: { error: "internal key required" }, status: 401 };
  }

  let files: BundleFile[];
  try {
    files = collectBundleFiles({
      zip: new Uint8Array(await request.arrayBuffer()),
    });
  } catch (error) {
    return { body: { error: String(error) }, status: 400 };
  }
  const version = bundleVersion(files);
  const prefix = `portal-templates/${templateId}/v${version}`;

  for (const file of files) {
    await deps.bucket.put(`${prefix}/${file.path}`, file.content, {
      httpMetadata: { contentType: contentTypeFor(file.path) },
    });
  }
  const manifest = {
    files: files.map((file) => ({
      contentType: contentTypeFor(file.path),
      path: file.path,
      size: file.size,
    })),
    templateId,
    version,
  };
  await deps.bucket.put(`${prefix}/manifest.json`, JSON.stringify(manifest), {
    httpMetadata: { contentType: "application/json" },
  });
  // the only mutable key — /script/:code reads it for the tenant's template
  await deps.bucket.put(`portal-templates/${templateId}/current`, version);

  return { body: { files: files.map((f) => f.path), version }, status: 200 };
};
