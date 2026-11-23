import { hotspotTenants } from "@repo/hotspot-db";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import type { PortalBranding } from "../../scripts/generate-portal/pages";
import { renderThemeCss } from "../../scripts/generate-portal/theme";
import type { Db } from "../db/client";
import { type OnboardingKnobs, renderOnboardingRsc } from "./onboard";

/** Length of a stripped uuid v7 (32 hex chars). */
export const SCRIPT_CODE_LENGTH = 32;

/**
 * Bearer capability code for GET /script/:code (+ /portal-data/:code/*):
 * uuid v7 without dashes — opaque and unguessable, so possession of the code
 * IS the authorization (capability URL). Assigned per tenant at seed /
 * onboarding time and never rotated silently.
 */
export const newScriptCode = (): string => uuidv7().replaceAll("-", "");

export interface TemplateManifestFile {
  contentType: string;
  path: string;
  size: number;
}

export interface TemplateManifest {
  files: TemplateManifestFile[];
  templateId: string;
  version: string;
}

/** Structural R2 + DB subset the route cores read (fixture-friendly). */
export interface PortalScriptDeps {
  bucket: {
    get(key: string): Promise<{ text(): Promise<string> } | null>;
  };
  db: Db;
  publicBaseUrl: string;
}

/** Tenant overrides — null/missing keys fall back to these defaults
 * (the proven warmindo scheme). */
export type TenantKnobs = Partial<OnboardingKnobs>;

const textOutcome = (
  body: string,
  headers: Record<string, string>,
  status: number
): ScriptDownloadOutcome => ({ body, headers, status });

export interface ScriptDownloadOutcome {
  body: string;
  headers: Record<string, string>;
  status: number;
}

const tenantByCode = async (deps: PortalScriptDeps, code: string) => {
  const [tenant] = await deps.db
    .select()
    .from(hotspotTenants)
    .where(eq(hotspotTenants.scriptCode, code))
    .limit(1);
  return tenant ?? null;
};

/** Template current pointer + manifest for a tenant's chosen template. */
const currentTemplate = async (
  deps: PortalScriptDeps,
  templateId: string
): Promise<{ manifest: TemplateManifest; version: string } | null> => {
  const current = await deps.bucket.get(
    `portal-templates/${templateId}/current`
  );
  if (!current) {
    return null;
  }
  const version = await current.text();
  const manifestObject = await deps.bucket.get(
    `portal-templates/${templateId}/v${version}/manifest.json`
  );
  if (!manifestObject) {
    return null;
  }
  return {
    manifest: JSON.parse(await manifestObject.text()) as TemplateManifest,
    version,
  };
};

const brandingOf = (tenant: {
  branding: unknown;
  name: string;
}): PortalBranding => {
  const branding = tenant.branding as { accent?: string } | null;
  return { accent: branding?.accent, name: tenant.name };
};

/**
 * GET /script/:code — the tenant's portal-update .rsc. The code is the
 * capability: unknown code → 404, template not yet published → 404.
 */

export const DEFAULT_KNOBS: OnboardingKnobs = {
  dnsMode: "isp",
  dnsServers: "1.1.1.1,8.8.8.8",
  dohServer: "https://cloudflare-dns.com/dns-query",

  lanSubnet: "192.168.1.0/24",
  portalBaseline: [],
  portalDomain: "hotspot.hieka.id",
  rateLimit: "6M/20M 40M/90M 3M/6M 32/32 8 2M/4M",
  romon: true,
  tunnelSubnet: "10.2.18.0/24",
};

export const scriptDownloadOutcome = async (
  deps: PortalScriptDeps,
  code: string
): Promise<ScriptDownloadOutcome> => {
  const tenant = await tenantByCode(deps, code);
  if (!tenant) {
    return textOutcome("script code tidak dikenal\n", {}, 404);
  }

  const templateId = tenant.templateId || "studio";
  const current = await currentTemplate(deps, templateId);
  if (!current) {
    return {
      body: "template portal belum di-publish — POST /api/v1/portal-template/:id/publish dulu\n",
      headers: {},
      status: 404,
    };
  }

  const knobs = {
    ...DEFAULT_KNOBS,
    ...((tenant.config ?? null) as TenantKnobs | null),
  };
  const secrets = (tenant.config ?? {}) as {
    tunnelServer?: string;
    tunnelUser?: string;
    tunnelPassword?: string;
  };

  const body = renderOnboardingRsc({
    apiPassword: tenant.apiPassword ?? "",
    apiUser: tenant.apiUser,
    baseUrl: deps.publicBaseUrl,
    code,
    knobs,
    manifest: current.manifest,
    slug: tenant.slug,
    tenantName: tenant.name,
    tunnelPassword: secrets.tunnelPassword ?? "",
    tunnelServer: secrets.tunnelServer ?? "",
    tunnelUser: secrets.tunnelUser ?? "",
  });

  return {
    body,
    headers: {
      "content-disposition": `attachment; filename="onboarding-${tenant.slug}-v${current.manifest.version}.rsc"`,
      "content-type": "text/plain; charset=utf-8",
    },
    status: 200,
  };
};

/**
 * GET /portal-data/:code/config.json — the tiny per-tenant JSON the SPA
 * fetches client-side (wordmark name + its own slug).
 */
export const tenantConfigOutcome = async (
  deps: PortalScriptDeps,
  code: string
): Promise<ScriptDownloadOutcome> => {
  const tenant = await tenantByCode(deps, code);
  if (!tenant) {
    return {
      body: "script code tidak dikenal\n",
      headers: {},
      status: 404,
    };
  }
  return {
    body: `${JSON.stringify({ name: tenant.name, slug: tenant.slug })}\n`,
    headers: {
      "cache-control": "public, max-age=300",
      "content-type": "application/json; charset=utf-8",
    },
    status: 200,
  };
};

/**
 * GET /portal-data/:code/branding.css — tiny per-tenant CSS overrides
 * (accent) layered on top of the shared css/theme.css.
 */
export const tenantBrandingOutcome = async (
  deps: PortalScriptDeps,
  code: string
): Promise<ScriptDownloadOutcome> => {
  const tenant = await tenantByCode(deps, code);
  if (!tenant) {
    return {
      body: "script code tidak dikenal\n",
      headers: {},
      status: 404,
    };
  }
  return {
    body: `${renderThemeCss(brandingOf(tenant))}\n`,
    headers: {
      "cache-control": "public, max-age=300",
      "content-type": "text/css; charset=utf-8",
    },
    status: 200,
  };
};
