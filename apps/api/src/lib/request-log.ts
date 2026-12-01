import { Elysia } from "elysia";

const requestStartTime = new WeakMap<Request, number>();

/**
 * Single-line JSON request logging.
 *
 * `console.log` is the only output path workerd forwards to the dev process,
 * which `apps/api/scripts/dev` tees into `logs/api.log` for agent reference.
 * The previous pino-based logger's stream never actually arrived there.
 */
export const requestLog = new Elysia({ name: "request-log" })
  .request(({ request }) => {
    requestStartTime.set(request, performance.now());
  })
  .afterResponse(({ request, set, responseValue }) => {
    if (request.method === "OPTIONS") {
      return;
    }

    const started = requestStartTime.get(request) ?? performance.now();
    // Handlers returning a raw `Response` (baresync sync routes) never touch
    // `set.status` — read the true status off the response value or every
    // sync 500 is logged as a healthy 200.
    const responseStatus =
      responseValue instanceof Response ? responseValue.status : undefined;
    // Fleet telemetry: which build is talking (sakti-pos-fleet-deployment).
    // Logged ONLY when the device sends the headers, so the fleet view is
    // aggregated from real traffic without new endpoints.
    const appVersion = request.headers.get("X-App-Version");
    const syncContract = request.headers.get("X-Sync-Contract");
    console.log(
      JSON.stringify({
        lvl: "info",
        origin: "API",
        msg: "request",
        method: request.method,
        path: new URL(request.url).pathname,
        status: set.status ?? responseStatus ?? 200,
        ms: Math.round(performance.now() - started),
        ...(appVersion ? { app_version: appVersion } : {}),
        ...(syncContract ? { sync_contract: syncContract } : {}),
      })
    );
  })
  .error(({ error, request, set }) => {
    if (request.method === "OPTIONS") {
      return;
    }

    // message + stack are what make worker 500s diagnosable at all — a
    // bare {name, status} turned every presign 500 into a dead end.
    console.log(
      JSON.stringify({
        lvl: "error",
        origin: "API",
        msg: "request",
        method: request.method,
        path: new URL(request.url).pathname,
        name: error instanceof Error ? error.name : "UnknownError",
        error_message: error instanceof Error ? error.message : String(error),
        stack:
          error instanceof Error
            ? error.stack?.split("\n").slice(0, 6).join(" | ")
            : undefined,
        status: set.status ?? 500,
      })
    );
  })
  .as("global");
