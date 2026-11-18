import { createHash } from "node:crypto";
import { hotspotTenants } from "@repo/hotspot-db";
import { eq } from "drizzle-orm";
import {
  type PortalBranding,
  renderAlogin,
  renderError,
  renderLogout,
  renderRedirect,
  renderStatus,
} from "../../../scripts/generate-portal/pages";
import { renderThemeCss } from "../../../scripts/generate-portal/theme";
import type { Db } from "../../db/client";
import { ROUTER_FILES } from "./router-files.generated";

/**
 * Portal bundle publish (plan Task 14-revised): assemble the router-hosted
 * portal (fixture login.html + generated native pages) into a versioned,
 * immutable R2 bundle the router fetches itself (design §8 — R2 is STORAGE,
 * never the serving tier).
 */

export interface BundleFile {
  content: string;
  path: string;
  size: number;
}

/** Structural R2 subset the route core uses (keeps tests honest + light). */
interface BundleBucket {
  get(key: string): Promise<{ text(): Promise<string> } | null>;
  put(
    key: string,
    value: string,
    opts?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
}

export interface PortalBundleDeps {
  bucket: BundleBucket;
  db: Db;
  internalKey: string;
  publicBaseUrl: string;
}

export interface PortalBundleOutcome {
  body: unknown;
  status: number;
}

const MANIFEST_KEY = "manifest.json";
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

/**
 * Router fixture (login.html + assets, byte-exact from the SPA build) plus
 * native pages rendered with the tenant branding. Deterministic order →
 * deterministic bundle version.
 */
export const collectBundleFiles = (over: {
  accent?: string;
  name?: string;
}): BundleFile[] => {
  const branding: PortalBranding = {
    accent: over.accent,
    name: over.name ?? "",
  };
  const encoder = new TextEncoder();
  const fromRouter = Object.entries(ROUTER_FILES).map(([path, content]) => ({
    content,
    path,
    size: encoder.encode(content).byteLength,
  }));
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
  return [...fromRouter, ...native];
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

export const portalBundleOutcome = async (
  deps: PortalBundleDeps,
  slug: string,
  request: Request
): Promise<PortalBundleOutcome> => {
  if (
    !deps.internalKey ||
    request.headers.get("x-internal-key") !== deps.internalKey
  ) {
    return { status: 401, body: { error: "internal key required" } };
  }

  const [tenant] = await deps.db
    .select()
    .from(hotspotTenants)
    .where(eq(hotspotTenants.slug, slug))
    .limit(1);
  if (!tenant) {
    return { status: 404, body: { error: `tenant tidak dikenal: ${slug}` } };
  }
  if (!tenant.scriptCode) {
    return {
      status: 400,
      body: { error: "tenant belum punya script_code — jalankan seed-tenant" },
    };
  }

  const branding = tenant.branding as { accent?: string } | null;
  const files = collectBundleFiles({
    accent: branding?.accent,
    name: tenant.name,
  });
  const version = await bundleVersion(files);
  const prefix = `portal/${slug}/v${version}`;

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
    slug,
    version,
  };
  await deps.bucket.put(`${prefix}/${MANIFEST_KEY}`, JSON.stringify(manifest), {
    httpMetadata: { contentType: "application/json" },
  });
  // "current" pointer — the only mutable key; /script/:code reads it
  await deps.bucket.put(`portal/${slug}/current`, version);

  const scriptUrl = `${new URL(request.url).origin}/script/${tenant.scriptCode}`;
  return {
    status: 200,
    body: { files: files.map((file) => file.path), scriptUrl, version },
  };
};
