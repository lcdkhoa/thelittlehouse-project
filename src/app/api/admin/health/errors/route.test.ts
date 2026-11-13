import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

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
    url: `http://localhost/api/admin/health/errors${query}`,
  } as unknown as NextRequest;
}

let tempDir: string;
const origLogDir = process.env.LOG_DIR;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({
    id: "admin-1",
    email: "admin@test.com",
    role: "admin",
  } as never);
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "health-errors-test-"));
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

describe("GET /api/admin/health/errors", () => {
  it("returns 401 when unauthenticated", async () => {
    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(401, "Unauthorized"));
    const res = await GET(makeReq());
    expect(res.status).toBe(401);
  });

  it("returns 403 when non-admin (teacher/student)", async () => {
    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(403, "Forbidden"));
    const res = await GET(makeReq());
    expect(res.status).toBe(403);
  });

  it("returns 200 with items and counts for admin, stripping latest.stack", async () => {
    const errorLogPath = path.join(tempDir, "error.log");
    const line1 = {
      ts: "2026-11-13T09:00:00.000Z",
      level: "error",
      source: "api",
      msg: "Database connection failed",
      version: "1.0.0",
      fp: "0123456789abcdef",
      route: "/api/courses",
      stack: "Error: Database connection failed\n    at query (src/lib/db.ts:10:5)",
    };
    const line2 = {
      ts: "2026-11-13T09:10:00.000Z",
      level: "error",
      source: "render",
      msg: "Render crash in navbar",
      version: "1.0.0",
      fp: "fedcba9876543210",
      route: "/courses",
      stack: "Error: Render crash\n    at Navbar (src/components/Nav.tsx:20:5)",
    };
    fs.writeFileSync(errorLogPath, `${JSON.stringify(line1)}\n${JSON.stringify(line2)}\n`, "utf8");

    prismaMock.errorIssue.findMany.mockResolvedValue([]);

    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.items).toHaveLength(2);
    expect(json.data.counts).toEqual({
      attention: 2,
      resolved: 0,
      ignored: 0,
      all: 2,
    });

    for (const item of json.data.items) {
      expect(item.latest.stack).toBeUndefined();
    }
  });

  it("filters by status and calculates counts before status filtering", async () => {
    const errorLogPath = path.join(tempDir, "error.log");
    const lineNew = {
      ts: "2026-11-13T09:00:00.000Z",
      level: "error",
      source: "api",
      msg: "New error",
      version: "1.0.0",
      fp: "1111111111111111",
      route: "/api/a",
    };
    const lineResolved = {
      ts: "2026-11-13T08:00:00.000Z",
      level: "error",
      source: "api",
      msg: "Resolved error",
      version: "1.0.0",
      fp: "2222222222222222",
      route: "/api/b",
    };
    const lineIgnored = {
      ts: "2026-11-13T07:00:00.000Z",
      level: "error",
      source: "cron",
      msg: "Ignored cron error",
      version: "1.0.0",
      fp: "3333333333333333",
      route: "/api/c",
    };
    fs.writeFileSync(
      errorLogPath,
      `${JSON.stringify(lineNew)}\n${JSON.stringify(lineResolved)}\n${JSON.stringify(lineIgnored)}\n`,
      "utf8",
    );

    prismaMock.errorIssue.findMany.mockResolvedValue([
      {
        fingerprint: "2222222222222222",
        status: "RESOLVED",
        resolvedAt: new Date("2026-11-13T08:30:00.000Z"),
        resolvedVersion: "1.0.0",
      },
      {
        fingerprint: "3333333333333333",
        status: "IGNORED",
        resolvedAt: null,
        resolvedVersion: null,
      },
    ]);

    // Query status=resolved
    const resResolved = await GET(makeReq("?status=resolved"));
    expect(resResolved.status).toBe(200);
    const jsonResolved = await resResolved.json();
    expect(jsonResolved.data.items).toHaveLength(1);
    expect(jsonResolved.data.items[0].fp).toBe("2222222222222222");
    expect(jsonResolved.data.counts).toEqual({
      attention: 1,
      resolved: 1,
      ignored: 1,
      all: 3,
    });

    // Query status=ignored
    const resIgnored = await GET(makeReq("?status=ignored"));
    const jsonIgnored = await resIgnored.json();
    expect(jsonIgnored.data.items).toHaveLength(1);
    expect(jsonIgnored.data.items[0].fp).toBe("3333333333333333");
    expect(jsonIgnored.data.counts.all).toBe(3);

    // Query status=all
    const resAll = await GET(makeReq("?status=all"));
    const jsonAll = await resAll.json();
    expect(jsonAll.data.items).toHaveLength(3);

    // Default status (attention) -> returns new (1111...)
    const resDefault = await GET(makeReq());
    const jsonDefault = await resDefault.json();
    expect(jsonDefault.data.items).toHaveLength(1);
    expect(jsonDefault.data.items[0].fp).toBe("1111111111111111");
  });

  it("filters by source (ignoring invalid source)", async () => {
    const errorLogPath = path.join(tempDir, "error.log");
    const lineApi = {
      ts: "2026-11-13T09:00:00.000Z",
      level: "error",
      source: "api",
      msg: "API error",
      version: "1.0.0",
      fp: "aaaa1111aaaa1111",
    };
    const lineCron = {
      ts: "2026-11-13T09:01:00.000Z",
      level: "error",
      source: "cron",
      msg: "Cron error",
      version: "1.0.0",
      fp: "bbbb2222bbbb2222",
    };
    fs.writeFileSync(
      errorLogPath,
      `${JSON.stringify(lineApi)}\n${JSON.stringify(lineCron)}\n`,
      "utf8",
    );

    prismaMock.errorIssue.findMany.mockResolvedValue([]);

    // Filter valid source=cron
    const resCron = await GET(makeReq("?source=cron&status=all"));
    const jsonCron = await resCron.json();
    expect(jsonCron.data.items).toHaveLength(1);
    expect(jsonCron.data.items[0].source).toBe("cron");
    expect(jsonCron.data.counts.all).toBe(1);

    // Filter strange source => ignored
    const resStrange = await GET(makeReq("?source=invalid_source&status=all"));
    const jsonStrange = await resStrange.json();
    expect(jsonStrange.data.items).toHaveLength(2);
    expect(jsonStrange.data.counts.all).toBe(2);
  });

  it("filters by q matching msg or route case-insensitively", async () => {
    const errorLogPath = path.join(tempDir, "error.log");
    const line1 = {
      ts: "2026-11-13T09:00:00.000Z",
      level: "error",
      source: "api",
      msg: "User not found in database",
      route: "/api/users/profile",
      version: "1.0.0",
      fp: "cccc3333cccc3333",
    };
    const line2 = {
      ts: "2026-11-13T09:01:00.000Z",
      level: "error",
      source: "api",
      msg: "Payment webhook timeout",
      route: "/api/payments/ipn",
      version: "1.0.0",
      fp: "dddd4444dddd4444",
    };
    fs.writeFileSync(errorLogPath, `${JSON.stringify(line1)}\n${JSON.stringify(line2)}\n`, "utf8");

    prismaMock.errorIssue.findMany.mockResolvedValue([]);

    // Match on msg
    const resMsg = await GET(makeReq("?q=USER&status=all"));
    const jsonMsg = await resMsg.json();
    expect(jsonMsg.data.items).toHaveLength(1);
    expect(jsonMsg.data.items[0].fp).toBe("cccc3333cccc3333");

    // Match on route
    const resRoute = await GET(makeReq("?q=PAYMENTS&status=all"));
    const jsonRoute = await resRoute.json();
    expect(jsonRoute.data.items).toHaveLength(1);
    expect(jsonRoute.data.items[0].fp).toBe("dddd4444dddd4444");
  });
});
