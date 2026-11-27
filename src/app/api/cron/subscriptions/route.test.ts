import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET /api/cron/subscriptions — CRON_SECRET-guarded expiry + reminder
 * job. Mocks prisma + the expire helper; i18n message tables stay real. Uses
 * vi.stubEnv to control the secret.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/subscription", () => ({ expireDueSubscriptions: vi.fn() }));
vi.mock("@/lib/subscription-reminders", () => ({ sendExpiryReminders: vi.fn() }));

import { GET } from "./route";
import { expireDueSubscriptions } from "@/lib/subscription";
import { sendExpiryReminders } from "@/lib/subscription-reminders";

const mockedExpire = vi.mocked(expireDueSubscriptions);
const mockedRemind = vi.mocked(sendExpiryReminders);

function makeReq(auth?: string): NextRequest {
  const headers = new Headers();
  if (auth) headers.set("authorization", auth);
  return { headers } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "sekret");
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/subscriptions", () => {
  it("runs both expiry and reminder helpers with one shared Date and returns all counts", async () => {
    mockedExpire.mockResolvedValue({ expiredCount: 4, expiredEmailCount: 3 });
    mockedRemind.mockResolvedValue({ reminderCount: 2, reminderEmailCount: 1 });

    const res = await GET(makeReq("Bearer sekret"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      success: true,
      expiredCount: 4,
      expiredEmailCount: 3,
      reminderCount: 2,
      reminderEmailCount: 1,
    });
    expect(mockedExpire).toHaveBeenCalledTimes(1);
    expect(mockedRemind).toHaveBeenCalledTimes(1);
    expect(mockedExpire.mock.calls[0][0]).toBeInstanceOf(Date);
    expect(mockedExpire.mock.calls[0][0]).toBe(mockedRemind.mock.calls[0][0]);
    expect(prismaMock.cronRun.create).toHaveBeenCalled();
  });

  it("rejects a wrong secret (401)", async () => {
    const res = await GET(makeReq("Bearer nope"));
    expect(res.status).toBe(401);
    expect(mockedExpire).not.toHaveBeenCalled();
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("rejects when CRON_SECRET is unset (401)", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const res = await GET(makeReq("Bearer sekret"));
    expect(res.status).toBe(401);
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("runs sendExpiryReminders even when expireDueSubscriptions throws, and returns 500 with reminder counts", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-cron-sub-test-"));
    process.env.LOG_DIR = tmpDir;
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mockedExpire.mockRejectedValue(new Error("db exploded"));
      mockedRemind.mockResolvedValue({ reminderCount: 2, reminderEmailCount: 1 });
      const res = await GET(makeReq("Bearer sekret"));
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(mockedRemind).toHaveBeenCalledTimes(1);
      expect(body).toEqual({
        success: false,
        error: "Internal server error",
        expiredCount: 0,
        expiredEmailCount: 0,
        reminderCount: 2,
        reminderEmailCount: 1,
      });

      const logFile = path.join(tmpDir, "error.log");
      expect(fs.existsSync(logFile)).toBe(true);
      const lines = fs.readFileSync(logFile, "utf8").trim().split("\n");
      const last = JSON.parse(lines.at(-1)!);
      expect(last.source).toBe("cron");
      expect(last.status).toBe(500);
      expect(last.route).toBe("GET /api/cron/subscriptions");
    } finally {
      delete process.env.LOG_DIR;
      fs.rmSync(tmpDir, { recursive: true, force: true });
      errSpy.mockRestore();
    }
  });

  it("returns 500 with expired counts when sendExpiryReminders throws after expireDueSubscriptions succeeds", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mockedExpire.mockResolvedValue({ expiredCount: 3, expiredEmailCount: 2 });
      mockedRemind.mockRejectedValue(new Error("reminders exploded"));

      const res = await GET(makeReq("Bearer sekret"));
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body).toEqual({
        success: false,
        error: "Internal server error",
        expiredCount: 3,
        expiredEmailCount: 2,
        reminderCount: 0,
        reminderEmailCount: 0,
      });
    } finally {
      errSpy.mockRestore();
    }
  });
});
