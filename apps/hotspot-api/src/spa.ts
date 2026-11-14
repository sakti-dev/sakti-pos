/** Serve the portals SPA from the R2 `spa/` prefix with SPA-routing rules:
 * extension-less paths fall back to index.html; a missing real asset 404s. */
export const serveSpa = async (
  bucket: R2Bucket,
  pathname: string
): Promise<Response> => {
  const key = pathname.replace(/^\/+/u, "").replace(/\/+$/u, "");
  const hasExtension = /\.[a-zA-Z0-9]+$/u.test(key);

  if (!key || !hasExtension) {
    const index = await bucket.get("spa/index.html");
    if (!index) {
      return new Response("SPA not deployed", { status: 404 });
    }
    return new Response(index.body, {
      headers: {
        "content-type": index.httpMetadata?.contentType ?? "text/html",
      },
    });
  }

  const asset = await bucket.get(`spa/${key}`);
  if (!asset) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(asset.body, {
    headers: {
      "content-type":
        asset.httpMetadata?.contentType ?? "application/octet-stream",
    },
  });
};
