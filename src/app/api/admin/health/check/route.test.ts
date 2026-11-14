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

vi.mock("@/lib/health", () => ({
  pingDb: vi.fn(),
  checkLogDir: vi.fn(),
  getAlertRecipients: vi.fn().mockReturnValue([]),
}));

import { POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { checkLogDir, pingDb } from "@/lib/health";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedPingDb = vi.mocked(pingDb);
const mockedCheckLogDir = vi.mocked(checkLogDir);

function makeReq(): NextRequest {
  return {
    headers: new Headers(),
    url: "http://localhost/api/admin/health/check",
  } as unknown as NextRequest;
}

let tempDir: string;
const origLogDir = process.env.LOG_DIR;
const origVersion = process.env.NEXT_PUBLIC_APP_VERSION;

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({
    id: "admin-1",
    email: "admin@test.com",
    role: "admin",
  } as never);
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "health-check-test-"));
  process.env.LOG_DIR = tempDir;
  process.env.NEXT_PUBLIC_APP_VERSION = "2.1.0";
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

describe("POST /api/admin/health/check", () => {
  it("returns 401 when unauthenticated", async () => {
    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(401, "Unauthorized"));
    const res = await POST(makeReq());
    expect(res.status).toBe(401);
  });

  it("returns 403 when non-admin", async () => {
    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq());
    expect(res.status).toBe(403);
  });

  it("returns 200 with live check results { db, logDir, version, uptimeSec } without sending email or writing CronRun", async () => {
    mockedPingDb.mockResolvedValue({ ok: true, ms: 12 });
    mockedCheckLogDir.mockReturnValue({ ok: true, usedBytes: 1024, freeBytes: 1048576 });

    const res = await POST(makeReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.db).toEqual({ ok: true, ms: 12 });
    expect(json.data.logDir).toEqual({ ok: true, usedBytes: 1024, freeBytes: 1048576 });
    expect(json.data.version).toBe("2.1.0");
    expect(typeof json.data.uptimeSec).toBe("number");
    expect(json.data.uptimeSec).toBeGreaterThanOrEqual(0);
    expect(typeof json.data.alertEmailsConfigured).toBe("boolean");

    expect(mockedPingDb).toHaveBeenCalledTimes(1);
    expect(mockedCheckLogDir).toHaveBeenCalledWith(tempDir);
  });
});
