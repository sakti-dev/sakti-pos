import { hotspotTenants } from "@repo/hotspot-db";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";

import type { Db } from "../db/client";

/** Length of a stripped uuid v7 (32 hex chars). */
export const SCRIPT_CODE_LENGTH = 32;

/**
 * Bearer capability code for GET /script/:code (onboarding .rsc download):
 * uuid v7 without dashes — opaque and unguessable, so possession of the code
 * IS the authorization (capability URL). Assigned per tenant at seed /
 * onboarding time and never rotated silently.
 */
export const newScriptCode = (): string => uuidv7().replaceAll("-", "");

export interface RscManifestFile {
  contentType: string;
  path: string;
  size: number;
}

export interface RscManifest {
  files: RscManifestFile[];
  slug: string;
  version: string;
}

/** Structural R2 subset the route core reads (fixture-friendly). */
export interface PortalScriptDeps {
  bucket: {
    get(key: string): Promise<{ text(): Promise<string> } | null>;
  };
  db: Db;
  publicBaseUrl: string;
}

export interface ScriptDownloadOutcome {
  body: string;
  headers: Record<string, string>;
  status: number;
}

/**
 * Pure renderer for the router-side portal update script. Layering point:
 * phase E layers the full onboarding knobs (design §6) around this same
 * function — keep it deterministic and auditable (labelled header, explicit
 * size checks, no RouterOS hotspot $() template vars anywhere).
 */
export const renderPortalUpdateRsc = (input: {
  baseUrl: string;
  manifest: RscManifest;
  slug: string;
  version: string;
}): string => {
  const prefix = `portal/${input.slug}/v${input.version}`;
  const lines: string[] = [
    `# portal update — ${input.slug}`,
    `# version: ${input.version}`,
    `# source: ${input.baseUrl}/${prefix}/`,
    ":local ok true",
  ];
  for (const file of input.manifest.files) {
    const url = `${input.baseUrl}/${prefix}/${file.path}`;
    const dst = `flash/hotspot/${file.path}`;
    lines.push(
      `:do {/tool fetch url="${url}" dst-path="${dst}" mode=https} on-error={:log error "portal-update: fetch gagal ${file.path}"}`
    );
    lines.push(
      `:if ([:len [/file find name="${dst}"]] = 0) do {:set ok false; :log error "portal-update: file hilang ${file.path}"}`
    );
    lines.push(
      `:if ([/file get [find name="${dst}"] size] != ${file.size}) do {:set ok false; :log error "portal-update: ukuran salah ${file.path}"}`
    );
  }
  lines.push(
    `:if ($ok) do {:log info "portal-update: ${input.slug} v${input.version} selesai"} else {:log error "portal-update: GAGAL — cek log di atas"}`
  );
  return `${lines.join("\n")}\n`;
};

/**
 * GET /script/:code — serve the current portal-update .rsc for a tenant.
 * The code is the capability: unknown code → 404, no published bundle → 404.
 */
export const scriptDownloadOutcome = async (
  deps: PortalScriptDeps,
  code: string
): Promise<ScriptDownloadOutcome> => {
  const textHeaders = { "content-type": "text/plain; charset=utf-8" };
  const [tenant] = await deps.db
    .select()
    .from(hotspotTenants)
    .where(eq(hotspotTenants.scriptCode, code))
    .limit(1);
  if (!tenant) {
    return {
      body: "script code tidak dikenal\n",
      headers: textHeaders,
      status: 404,
    };
  }

  const current = await deps.bucket.get(`portal/${tenant.slug}/current`);
  if (!current) {
    return {
      body: "portal belum di-publish — POST /api/v1/tenant/:slug/portal-bundle dulu\n",
      headers: textHeaders,
      status: 404,
    };
  }
  const version = await current.text();

  const manifestObj = await deps.bucket.get(
    `portal/${tenant.slug}/v${version}/manifest.json`
  );
  if (!manifestObj) {
    return {
      body: `manifest v${version} tidak ditemukan\n`,
      headers: textHeaders,
      status: 404,
    };
  }
  const manifest = JSON.parse(await manifestObj.text()) as RscManifest;

  return {
    body: renderPortalUpdateRsc({
      baseUrl: deps.publicBaseUrl,
      manifest,
      slug: tenant.slug,
      version,
    }),
    headers: {
      "content-disposition": `attachment; filename="portal-${tenant.slug}-v${version}.rsc"`,
      ...textHeaders,
    },
    status: 200,
  };
};
