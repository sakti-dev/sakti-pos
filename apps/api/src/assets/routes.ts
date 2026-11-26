import { env } from "cloudflare:workers";
import { assets, userMerchants } from "@sync-contract/api-schema";
import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { v7 as uuidv7 } from "uuid";
import { db } from "../db";
import { ForbiddenRequestError, throwIfFalse } from "../lib/request-auth";
import { presignS3DownloadUrl, presignS3Url } from "../lib/s3-presign";
import { BadRequestError, requireNonEmptyString } from "../lib/validation";
import { authenticateSyncRequest } from "../sync/sync-auth";
import {
  AssetPresignDownloadRequest,
  AssetPresignUploadRequest,
} from "./assets.model";

/** Worker 500s are otherwise opaque: the client sees a bare
    "Internal Server Error" and the request log keeps only the error NAME.
    Mirror logSyncError's cause-chain + stack capture for asset routes. */
function logAssetError(kind: string, error: unknown): void {
  const chain: string[] = [];
  const stacks: (string | undefined)[] = [];
  let current = error;
  for (let depth = 0; current instanceof Error && depth < 5; depth++) {
    chain.push(`${current.name}: ${current.message}`);
    stacks.push(current.stack?.split("\n").slice(0, 4).join(" | "));
    current = current.cause as Error | undefined;
  }
  console.log(
    JSON.stringify({
      lvl: "error",
      origin: "API",
      msg: "asset_route_failed",
      kind,
      chain,
      stacks,
    })
  );
}

async function verifyMerchantAccess(
  userId: string,
  merchantId: string
): Promise<boolean> {
  const [row] = await db
    .select({ id: userMerchants.id })
    .from(userMerchants)
    .where(
      and(
        eq(userMerchants.userId, userId),
        eq(userMerchants.merchantId, merchantId)
      )
    )
    .limit(1);
  return !!row;
}

function getAssetStorageConfig(): {
  accessKeyId: string;
  bucket: string;
  endpoint: string;
  region: string;
  secretAccessKey: string;
} {
  const bucket = env.ASSET_S3_BUCKET;
  const endpoint = env.ASSET_S3_ENDPOINT;
  const accessKeyId = env.ASSET_S3_ACCESS_KEY_ID;
  const secretAccessKey = env.ASSET_S3_SECRET_ACCESS_KEY;
  const region = env.ASSET_S3_REGION ?? "auto";

  if (!(bucket && endpoint && accessKeyId && secretAccessKey)) {
    throw new Error("Asset storage is not configured");
  }

  return { accessKeyId, bucket, endpoint, region, secretAccessKey };
}

function normalizeOptionalString(value: string): string | null {
  return value.trim().length > 0 ? value : null;
}

export const assetsRoutes = new Elysia({ prefix: "/api/v1/assets" })
  .post(
    "/presign-upload",
    {
      body: AssetPresignUploadRequest,
    },
    async ({ body, request, set }) => {
      let merchantId: string;
      let contentType: string;
      try {
        merchantId = requireNonEmptyString(body.merchantId, "merchantId");
        contentType = requireNonEmptyString(body.contentType, "contentType");
      } catch (error) {
        if (error instanceof BadRequestError) {
          set.status = error.status;
          return { error: error.message };
        }
        throw error;
      }

      // Both credential kinds may presign: cloud sessions (grandfathered
      // devices) and device tokens (provisioned devices hold no session).
      const auth = await authenticateSyncRequest(request);
      if (!auth.ok) {
        set.status = auth.status;
        return auth.body;
      }
      if (auth.auth.kind === "user") {
        throwIfFalse(
          await verifyMerchantAccess(auth.auth.userId, merchantId),
          new ForbiddenRequestError()
        );
      } else {
        throwIfFalse(
          auth.auth.device.merchantId === merchantId,
          new ForbiddenRequestError()
        );
      }

      const objectKey =
        normalizeOptionalString(body.objectKey ?? "") ??
        `${merchantId}/assets/${normalizeOptionalString(body.assetId ?? "") ?? uuidv7()}`;
      // objectKey is deterministic: {merchantId}/assets/{assetId} with UUIDv7 asset IDs.
      // Collision is astronomically unlikely — no guard needed.

      let uploadUrl: string;
      try {
        const storage = getAssetStorageConfig();
        uploadUrl = await presignS3Url({
          accessKeyId: storage.accessKeyId,
          bucket: storage.bucket,
          contentType,
          endpoint: storage.endpoint,
          expiresInSeconds: 900,
          method: "PUT",
          objectKey,
          payloadHash: "UNSIGNED-PAYLOAD",
          region: storage.region,
          secretAccessKey: storage.secretAccessKey,
        });
      } catch (error) {
        logAssetError("presign-upload", error);
        set.status = 500;
        return { error: "Failed to presign upload" };
      }

      return {
        uploadUrl,
        objectKey,
        requiredHeaders: [{ name: "Content-Type", value: contentType }],
      };
    }
  )
  .post(
    "/presign-download",
    {
      body: AssetPresignDownloadRequest,
    },
    async ({ body, request, set }) => {
      let assetId: string;
      try {
        assetId = requireNonEmptyString(body.assetId, "assetId");
      } catch (error) {
        if (error instanceof BadRequestError) {
          set.status = error.status;
          return { error: error.message };
        }
        throw error;
      }

      const auth = await authenticateSyncRequest(request);
      if (!auth.ok) {
        set.status = auth.status;
        return auth.body;
      }

      const [asset] = await db
        .select()
        .from(assets)
        .where(eq(assets.id, assetId))
        .limit(1);

      if (!asset) {
        set.status = 404;
        return { error: "Asset not found" };
      }

      if (auth.auth.kind === "user") {
        throwIfFalse(
          await verifyMerchantAccess(auth.auth.userId, asset.merchantId),
          new ForbiddenRequestError()
        );
      } else {
        throwIfFalse(
          auth.auth.device.merchantId === asset.merchantId,
          new ForbiddenRequestError()
        );
      }

      if (!asset.objectKey) {
        set.status = 400;
        return { error: "Asset has no object key" };
      }

      let downloadUrl: string;
      try {
        const storage = getAssetStorageConfig();
        downloadUrl = await presignS3DownloadUrl({
          accessKeyId: storage.accessKeyId,
          bucket: storage.bucket,
          endpoint: storage.endpoint,
          expiresInSeconds: 900,
          objectKey: asset.objectKey,
          region: storage.region,
          secretAccessKey: storage.secretAccessKey,
        });
      } catch (error) {
        logAssetError("presign-download", error);
        set.status = 500;
        return { error: "Failed to presign download" };
      }

      return {
        downloadUrl,
      };
    }
  );
