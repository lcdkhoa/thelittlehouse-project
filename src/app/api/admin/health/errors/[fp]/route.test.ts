import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../../test/prisma-mock";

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

vi.mock("@/lib/admin-audit", () => ({
  logAdminAction: vi.fn(),
}));

import { GET, PATCH } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedLogAdminAction = vi.mocked(logAdminAction);

function makeReq(
  url = "http://localhost/api/admin/health/errors/0123456789abcdef",
  body?: unknown,
): NextRequest {
  return {
    headers: new Headers({ "content-type": "application/json" }),
    url,
    json: async () => body,
  } as unknown as NextRequest;
}

let tempDir: string;
const origLogDir = process.env.LOG_DIR;
const origVersion = process.env.NEXT_PUBLIC_APP_VERSION;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({
    id: "admin-1",
    email: "admin@test.com",
    role: "admin",
  } as never);
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "health-fp-test-"));
  process.env.LOG_DIR = tempDir;
  process.env.NEXT_PUBLIC_APP_VERSION = "2.0.0";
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
  if (origVersion !== undefined) {
    process.env.NEXT_PUBLIC_APP_VERSION = origVersion;
  } else {
    delete process.env.NEXT_PUBLIC_APP_VERSION;
  }
});

describe("GET /api/admin/health/errors/[fp]", () => {
  const validFp = "0123456789abcdef";
  const params = { params: Promise.resolve({ fp: validFp }) };

  it("returns 401 when unauthenticated", async () => {
    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(401, "Unauthorized"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(401);
  });

  it("returns 403 when non-admin", async () => {
    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(403, "Forbidden"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("returns 400 when fp format is invalid", async () => {
    const invalidParams = { params: Promise.resolve({ fp: "invalid-fp" }) };
    const res = await GET(makeReq(), invalidParams);
    expect(res.status).toBe(400);
  });

  it("returns 404 when group is not found in logs", async () => {
    fs.writeFileSync(path.join(tempDir, "error.log"), "", "utf8");
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("returns 200 with full group details, status, and issue snapshot", async () => {
    const logLine = {
      ts: "2026-11-13T09:00:00.000Z",
      level: "error",
      source: "api",
      msg: "Database connection failed",
      version: "1.0.0",
      fp: validFp,
      route: "/api/courses",
      stack: "Error: Database connection failed\n    at query (src/lib/db.ts:10:5)",
    };
    fs.writeFileSync(path.join(tempDir, "error.log"), `${JSON.stringify(logLine)}\n`, "utf8");

    prismaMock.errorIssue.findUnique.mockResolvedValue({
      fingerprint: validFp,
      status: "OPEN",
      resolvedAt: null,
      resolvedVersion: null,
    });

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.fp).toBe(validFp);
    expect(json.data.status).toBe("new");
    expect(json.data.latest.stack).toBe(logLine.stack);
    expect(json.data.issue).toEqual({
      status: "OPEN",
      resolvedAt: null,
      resolvedVersion: null,
    });
  });

  it("returns status: 'regressed' when issue is RESOLVED but a log line is newer than resolvedAt", async () => {
    const logLine = {
      ts: "2026-11-13T10:00:00.000Z",
      level: "error",
      source: "api",
      msg: "Database connection failed again",
      version: "2.0.0",
      fp: validFp,
    };
    fs.writeFileSync(path.join(tempDir, "error.log"), `${JSON.stringify(logLine)}\n`, "utf8");

    prismaMock.errorIssue.findUnique.mockResolvedValue({
      fingerprint: validFp,
      status: "RESOLVED",
      resolvedAt: new Date("2026-11-13T09:00:00.000Z"),
      resolvedVersion: "1.0.0",
    });

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.status).toBe("regressed");
  });
});

describe("PATCH /api/admin/health/errors/[fp]", () => {
  const validFp = "0123456789abcdef";
  const params = { params: Promise.resolve({ fp: validFp }) };

  it("returns 401 when unauthenticated", async () => {
    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(401, "Unauthorized"));
    const res = await PATCH(makeReq("http://localhost", { status: "RESOLVED" }), params);
    expect(res.status).toBe(401);
  });

  it("returns 403 when non-admin", async () => {
    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(403, "Forbidden"));
    const res = await PATCH(makeReq("http://localhost", { status: "RESOLVED" }), params);
    expect(res.status).toBe(403);
  });

  it("returns 400 when fp format is invalid", async () => {
    const invalidParams = { params: Promise.resolve({ fp: "invalid-fp" }) };
    const res = await PATCH(makeReq("http://localhost", { status: "RESOLVED" }), invalidParams);
    expect(res.status).toBe(400);
  });

  it("returns 400 when body status is invalid", async () => {
    const res = await PATCH(makeReq("http://localhost", { status: "UNKNOWN" }), params);
    expect(res.status).toBe(400);
  });

  it("upserts RESOLVED with resolvedAt and resolvedVersion, logs audit action, and returns { fingerprint, status }", async () => {
    prismaMock.errorIssue.upsert.mockResolvedValue({
      fingerprint: validFp,
      status: "RESOLVED",
      resolvedAt: new Date(),
      resolvedVersion: "2.0.0",
      updatedById: "admin-1",
    });

    const res = await PATCH(makeReq("http://localhost", { status: "RESOLVED" }), params);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toEqual({ fingerprint: validFp, status: "RESOLVED" });

    expect(prismaMock.errorIssue.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { fingerprint: validFp },
        create: expect.objectContaining({
          fingerprint: validFp,
          status: "RESOLVED",
          resolvedAt: expect.any(Date),
          resolvedVersion: "2.0.0",
          updatedById: "admin-1",
        }),
        update: expect.objectContaining({
          status: "RESOLVED",
          resolvedAt: expect.any(Date),
          resolvedVersion: "2.0.0",
          updatedById: "admin-1",
        }),
      }),
    );

    expect(mockedLogAdminAction).toHaveBeenCalledWith({
      actor: expect.objectContaining({ id: "admin-1" }),
      action: "error_issue.resolved",
      resource: "error_issue",
      targetId: validFp,
    });
  });

  it("upserts IGNORED with null resolvedAt and resolvedVersion", async () => {
    prismaMock.errorIssue.upsert.mockResolvedValue({
      fingerprint: validFp,
      status: "IGNORED",
      resolvedAt: null,
      resolvedVersion: null,
      updatedById: "admin-1",
    });

    const res = await PATCH(makeReq("http://localhost", { status: "IGNORED" }), params);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toEqual({ fingerprint: validFp, status: "IGNORED" });

    expect(prismaMock.errorIssue.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          status: "IGNORED",
          resolvedAt: null,
          resolvedVersion: null,
        }),
        update: expect.objectContaining({
          status: "IGNORED",
          resolvedAt: null,
          resolvedVersion: null,
        }),
      }),
    );

    expect(mockedLogAdminAction).toHaveBeenCalledWith({
      actor: expect.objectContaining({ id: "admin-1" }),
      action: "error_issue.ignored",
      resource: "error_issue",
      targetId: validFp,
    });
  });

  it("upserts OPEN with null resolvedAt and resolvedVersion", async () => {
    prismaMock.errorIssue.upsert.mockResolvedValue({
      fingerprint: validFp,
      status: "OPEN",
      resolvedAt: null,
      resolvedVersion: null,
      updatedById: "admin-1",
    });

    const res = await PATCH(makeReq("http://localhost", { status: "OPEN" }), params);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toEqual({ fingerprint: validFp, status: "OPEN" });

    expect(mockedLogAdminAction).toHaveBeenCalledWith({
      actor: expect.objectContaining({ id: "admin-1" }),
      action: "error_issue.open",
      resource: "error_issue",
      targetId: validFp,
    });
  });
});
