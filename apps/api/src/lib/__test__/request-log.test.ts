import { Elysia } from "elysia";
import { afterEach, describe, expect, test, vi } from "vitest";
import { requestLog } from "../request-log";

const lines: string[] = [];
vi.spyOn(console, "log").mockImplementation((line: unknown) => {
  lines.push(typeof line === "string" ? line : String(line));
});

afterEach(() => {
  lines.length = 0;
});

function parseLine(line: string): Record<string, unknown> {
  return JSON.parse(line) as Record<string, unknown>;
}

describe("requestLog", () => {
  test("emits one JSON line per request with method/path/status/ms", async () => {
    const app = new Elysia().use(requestLog).get("/ping", () => "pong");
    const res = await app.handle(new Request("http://localhost/ping"));

    expect(res.status).toBe(200);
    expect(lines.length).toBe(1);
    const parsed = parseLine(lines[0]!);
    expect(parsed.lvl).toBe("info");
    expect(parsed.origin).toBe("API");
    expect(parsed.msg).toBe("request");
    expect(parsed.method).toBe("GET");
    expect(parsed.path).toBe("/ping");
    expect(parsed.status).toBe(200);
    expect(typeof parsed.ms).toBe("number");
  });

  test("carries fleet telemetry headers when present", async () => {
    const app = new Elysia().use(requestLog).get("/ping", () => "pong");
    await app.handle(
      new Request("http://localhost/ping", {
        headers: {
          "X-App-Version": "1.4.2",
          "X-Sync-Contract": "2026-12-01",
        },
      })
    );

    const parsed = parseLine(lines[0]!);
    expect(parsed.app_version).toBe("1.4.2");
    expect(parsed.sync_contract).toBe("2026-12-01");
  });

  test("omits fleet fields when headers are absent", async () => {
    const app = new Elysia().use(requestLog).get("/ping", () => "pong");
    await app.handle(new Request("http://localhost/ping"));

    const parsed = parseLine(lines[0]!);
    expect("app_version" in parsed).toBe(false);
    expect("sync_contract" in parsed).toBe(false);
  });

  test("does not log OPTIONS preflight", async () => {
    const app = new Elysia().use(requestLog);
    await app.handle(
      new Request("http://localhost/any", { method: "OPTIONS" })
    );

    expect(lines.length).toBe(0);
  });

  test("logs thrown errors at lvl=error with name, message and stack", async () => {
    const app = new Elysia().use(requestLog).get("/boom", () => {
      throw new Error("secret-internal-detail");
    });
    const res = await app.handle(new Request("http://localhost/boom"));

    expect(res.status).toBe(500);
    const errLine = lines.find(
      (l) => (parseLine(l) as Record<string, unknown>).lvl === "error"
    );
    expect(errLine).toBeDefined();
    const parsed = parseLine(errLine!) as Record<string, unknown>;
    expect(parsed.name).toBe("Error");
    expect(parsed.status).toBe(500);
    // message + stack are what make worker 500s diagnosable at all — a
    // bare {name, status} turned every presign 500 into a dead end.
    expect(parsed.error_message).toBe("secret-internal-detail");
    expect(String(parsed.stack)).toContain("secret-internal-detail");
  });

  test("does not log OPTIONS even when the route throws", async () => {
    const app = new Elysia().use(requestLog).get("/x", ({ set }) => {
      set.status = 400;
      return "bad";
    });
    await app.handle(new Request("http://localhost/x", { method: "OPTIONS" }));

    expect(lines.length).toBe(0);
  });

  test("falls back to the raw Response status when set.status is unset", async () => {
    // Handlers returning a raw `Response` (e.g. the baresync sync routes'
    // error envelopes) never update `set.status` — the line must carry the
    // real status or every sync 500 reads as a healthy 200 in the logs.
    const app = new Elysia().use(requestLog).post(
      "/raw",
      () =>
        new Response(JSON.stringify({ code: "sync_unknown" }), {
          status: 500,
          headers: { "content-type": "application/json" },
        })
    );
    const res = await app.handle(
      new Request("http://localhost/raw", { method: "POST" })
    );

    expect(res.status).toBe(500);
    const requestLine = lines.find((l) => {
      try {
        return (JSON.parse(l) as Record<string, unknown>).msg === "request";
      } catch {
        return false;
      }
    });
    const parsed = parseLine(requestLine!);
    expect(parsed.status).toBe(500);
  });
});
