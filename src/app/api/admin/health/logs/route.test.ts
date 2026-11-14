import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requireAdmin: vi.fn() };
});

import { GET } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";

const mockedRequireAdmin = vi.mocked(requireAdmin);

function makeReq(query = ""): NextRequest {
  return {
    headers: new Headers(),
    url: `http://localhost/api/admin/health/logs${query}`,
  } as unknown as NextRequest;
}

let tempDir: string;
const origLogDir = process.env.LOG_DIR;

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({ id: "admin-1", email: "admin@test.com", role: "admin" } as never);
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "health-logs-test-"));
  process.env.LOG_DIR = tempDir;
});

afterEach(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
  if (origLogDir !== undefined) {
    process.env.LOG_DIR = origLogDir;
  } else {
    delete process.env.LOG_DIR;
  }
});

describe("GET /api/admin/health/logs", () => {
  it("returns 401 when unauthenticated", async () => {
    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(401, "Unauthorized"));
    const res = await GET(makeReq());
    expect(res.status).toBe(401);
  });

  it("returns 403 when non-admin", async () => {
    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(403, "Forbidden"));
    const res = await GET(makeReq());
    expect(res.status).toBe(403);
  });

  it("merges app.log and error.log, sorts by ts descending, and removes duplicates (e.g. warn lines)", async () => {
    const warnLine = {
      ts: "2026-11-13T09:05:00.000Z",
      level: "warn",
      source: "cron",
      msg: "Media purge item failed",
      version: "1.0.0",
    };
    const infoLine = {
      ts: "2026-11-13T09:00:00.000Z",
      level: "info",
      source: "auth",
      msg: "User signed in",
      version: "1.0.0",
    };
    const errorLine = {
      ts: "2026-11-13T09:10:00.000Z",
      level: "error",
      source: "api",
      msg: "Internal server error",
      version: "1.0.0",
    };

    // app.log has infoLine and warnLine
    fs.writeFileSync(
      path.join(tempDir, "app.log"),
      `${JSON.stringify(infoLine)}\n${JSON.stringify(warnLine)}\n`,
      "utf8",
    );
    // error.log has warnLine and errorLine
    fs.writeFileSync(
      path.join(tempDir, "error.log"),
      `${JSON.stringify(warnLine)}\n${JSON.stringify(errorLine)}\n`,
      "utf8",
    );

    const res = await GET(makeReq("?level=all"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);

    // Expected order: errorLine (09:10), warnLine (09:05), infoLine (09:00)
    // warnLine appears only once!
    expect(json.data.items).toHaveLength(3);
    expect(json.data.items[0].ts).toBe("2026-11-13T09:10:00.000Z");
    expect(json.data.items[1].ts).toBe("2026-11-13T09:05:00.000Z");
    expect(json.data.items[2].ts).toBe("2026-11-13T09:00:00.000Z");
    expect(json.data.nextCursor).toBeNull();
  });

  it("filters by level and falls back to info on unrecognized level", async () => {
    const lineInfo = {
      ts: "2026-11-13T09:00:00.000Z",
      level: "info",
      source: "api",
      msg: "Info message",
      version: "1.0.0",
    };
    const lineWarn = {
      ts: "2026-11-13T09:01:00.000Z",
      level: "warn",
      source: "api",
      msg: "Warn message",
      version: "1.0.0",
    };
    const lineError = {
      ts: "2026-11-13T09:02:00.000Z",
      level: "error",
      source: "api",
      msg: "Error message",
      version: "1.0.0",
    };

    fs.writeFileSync(
      path.join(tempDir, "app.log"),
      `${JSON.stringify(lineInfo)}\n${JSON.stringify(lineWarn)}\n`,
      "utf8",
    );
    fs.writeFileSync(
      path.join(tempDir, "error.log"),
      `${JSON.stringify(lineWarn)}\n${JSON.stringify(lineError)}\n`,
      "utf8",
    );

    // level=error
    const resErr = await GET(makeReq("?level=error"));
    const jsonErr = await resErr.json();
    expect(jsonErr.data.items).toHaveLength(1);
    expect(jsonErr.data.items[0].level).toBe("error");

    // level=warn (includes warn and error)
    const resWarn = await GET(makeReq("?level=warn"));
    const jsonWarn = await resWarn.json();
    expect(jsonWarn.data.items).toHaveLength(2);

    // level=unknown -> fallback to info (all info, warn, error)
    const resUnknown = await GET(makeReq("?level=invalid_level"));
    const jsonUnknown = await resUnknown.json();
    expect(jsonUnknown.data.items).toHaveLength(3);
  });

  it("filters by q and from/to date ISO range (ignoring invalid ISO)", async () => {
    const line1 = {
      ts: "2026-11-13T08:00:00.000Z",
      level: "info",
      source: "api",
      msg: "Query needle in haystack",
      version: "1.0.0",
    };
    const line2 = {
      ts: "2026-11-13T09:00:00.000Z",
      level: "info",
      source: "api",
      msg: "Another needle entry",
      version: "1.0.0",
    };
    const line3 = {
      ts: "2026-11-13T10:00:00.000Z",
      level: "info",
      source: "api",
      msg: "No match here",
      version: "1.0.0",
    };

    fs.writeFileSync(
      path.join(tempDir, "app.log"),
      `${JSON.stringify(line1)}\n${JSON.stringify(line2)}\n${JSON.stringify(line3)}\n`,
      "utf8",
    );

    // Filter by q
    const resQ = await GET(makeReq("?q=NEEDLE&level=all"));
    const jsonQ = await resQ.json();
    expect(jsonQ.data.items).toHaveLength(2);

    // Filter by from/to
    const resRange = await GET(
      makeReq("?from=2026-11-13T08:30:00.000Z&to=2026-11-13T09:30:00.000Z&level=all"),
    );
    const jsonRange = await resRange.json();
    expect(jsonRange.data.items).toHaveLength(1);
    expect(jsonRange.data.items[0].ts).toBe("2026-11-13T09:00:00.000Z");

    // Invalid ISO is ignored
    const resInvalidIso = await GET(makeReq("?from=invalid-iso&to=bad-date&level=all"));
    const jsonInvalidIso = await resInvalidIso.json();
    expect(jsonInvalidIso.data.items).toHaveLength(3);
  });

  it("supports pagination with cursor and ignores ?file=../../etc/passwd path traversal", async () => {
    const lines = [];
    for (let i = 0; i < 250; i += 1) {
      lines.push(
        JSON.stringify({
          ts: new Date(Date.now() - i * 1000).toISOString(),
          level: "info",
          source: "api",
          msg: `Log entry ${i}`,
          version: "1.0.0",
        }),
      );
    }
    fs.writeFileSync(path.join(tempDir, "app.log"), lines.join("\n") + "\n", "utf8");

    // Attempt path traversal with file param
    const res1 = await GET(makeReq("?file=../../etc/passwd&level=all"));
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.data.items).toHaveLength(200);
    expect(json1.data.nextCursor).toBe("200");

    // Next page
    const res2 = await GET(makeReq("?cursor=200&level=all"));
    const json2 = await res2.json();
    expect(json2.data.items).toHaveLength(50);
    expect(json2.data.nextCursor).toBeNull();
  });

  it("keeps two identical error lines from parallel requests", async () => {
    const infoLine = {
      ts: "2026-11-13T09:00:00.000Z",
      level: "info",
      source: "auth",
      msg: "User signed in",
      version: "1.0.0",
    };
    const errorLine = {
      ts: "2026-11-13T10:00:00.000Z",
      level: "error",
      source: "api",
      msg: "Internal server error",
      version: "1.0.0",
    };

    fs.writeFileSync(path.join(tempDir, "app.log"), `${JSON.stringify(infoLine)}\n`, "utf8");
    // Two parallel requests failed in the same millisecond → byte-identical error lines.
    fs.writeFileSync(
      path.join(tempDir, "error.log"),
      `${JSON.stringify(errorLine)}\n${JSON.stringify(errorLine)}\n`,
      "utf8",
    );

    const res = await GET(makeReq("?level=all"));
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.data.items).toHaveLength(3);
    expect(json.data.items[0].level).toBe("error");
    expect(json.data.items[1].level).toBe("error");
    expect(json.data.items[2].level).toBe("info");
  });

  it("drops only the error.log copy of a warn line that is also in app.log", async () => {
    const warnLine = {
      ts: "2026-11-13T09:05:00.000Z",
      level: "warn",
      source: "cron",
      msg: "Media purge item failed",
      version: "1.0.0",
    };
    const errorLine = {
      ts: "2026-11-13T09:10:00.000Z",
      level: "error",
      source: "api",
      msg: "Internal server error",
      version: "1.0.0",
    };

    fs.writeFileSync(path.join(tempDir, "app.log"), `${JSON.stringify(warnLine)}\n`, "utf8");
    // error.log holds the same serialized warn line plus a real error line.
    fs.writeFileSync(
      path.join(tempDir, "error.log"),
      `${JSON.stringify(warnLine)}\n${JSON.stringify(errorLine)}\n`,
      "utf8",
    );

    const res = await GET(makeReq("?level=all"));
    const json = await res.json();

    expect(json.data.items).toHaveLength(2);
    expect(json.data.items[0].ts).toBe("2026-11-13T09:10:00.000Z");
    expect(json.data.items[0].level).toBe("error");
    expect(json.data.items[1].ts).toBe("2026-11-13T09:05:00.000Z");
    expect(json.data.items[1].level).toBe("warn");
  });

  it("merges newest first without re-sorting", async () => {
    const appNewest = {
      ts: "2026-11-13T10:05:00.000Z",
      level: "info",
      source: "api",
      msg: "app.log newest",
      version: "1.0.0",
    };
    const appOldest = {
      ts: "2026-11-13T10:01:00.000Z",
      level: "info",
      source: "api",
      msg: "app.log oldest",
      version: "1.0.0",
    };
    const errorNewer = {
      ts: "2026-11-13T10:04:00.000Z",
      level: "error",
      source: "api",
      msg: "error.log newer",
      version: "1.0.0",
    };
    const errorOlder = {
      ts: "2026-11-13T10:02:00.000Z",
      level: "error",
      source: "api",
      msg: "error.log older",
      version: "1.0.0",
    };

    // Files are appended oldest → newest; readLogLines returns newest → oldest.
    fs.writeFileSync(
      path.join(tempDir, "app.log"),
      `${JSON.stringify(appOldest)}\n${JSON.stringify(appNewest)}\n`,
      "utf8",
    );
    fs.writeFileSync(
      path.join(tempDir, "error.log"),
      `${JSON.stringify(errorOlder)}\n${JSON.stringify(errorNewer)}\n`,
      "utf8",
    );

    const res = await GET(makeReq("?level=all"));
    const json = await res.json();

    expect(json.data.items.map((item: { ts: string }) => item.ts)).toEqual([
      "2026-11-13T10:05:00.000Z",
      "2026-11-13T10:04:00.000Z",
      "2026-11-13T10:02:00.000Z",
      "2026-11-13T10:01:00.000Z",
    ]);
  });
});
