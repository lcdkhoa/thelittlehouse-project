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

import { GET } from "./route";
import { expireDueSubscriptions } from "@/lib/subscription";

const mockedExpire = vi.mocked(expireDueSubscriptions);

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
  it("runs the job when the CRON_SECRET matches", async () => {
    mockedExpire.mockResolvedValue(4);
    prismaMock.user.findMany.mockResolvedValue([]); // no upcoming expiries

    const res = await GET(makeReq("Bearer sekret"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({ success: true, expiredCount: 4, reminderCount: 0 });
    expect(prismaMock.cronRun.create).toHaveBeenCalled();
  });

  it("sends a reminder for a user whose reminder is not yet recorded", async () => {
    mockedExpire.mockResolvedValue(0);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", tier: "premium", tierExpiresAt: new Date("2999-01-05"), expiryReminderFor: null },
    ]);
    prismaMock.notification.create.mockResolvedValue({});
    prismaMock.user.update.mockResolvedValue({});

    const res = await GET(makeReq("Bearer sekret"));
    const body = await res.json();

    expect(body.reminderCount).toBe(1);
    expect(prismaMock.notification.create).toHaveBeenCalledOnce();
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

  it("reports error to error.log and returns 500 when subscription cron throws", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-cron-sub-test-"));
    process.env.LOG_DIR = tmpDir;
    try {
      mockedExpire.mockRejectedValue(new Error("db exploded"));
      const res = await GET(makeReq("Bearer sekret"));
      expect(res.status).toBe(500);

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
    }
  });
});
