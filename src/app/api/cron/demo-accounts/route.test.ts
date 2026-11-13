import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { mockEvictUserSessions } = vi.hoisted(() => ({ mockEvictUserSessions: vi.fn() }));
vi.mock("@/lib/session-cache", () => ({ evictUserSessions: mockEvictUserSessions }));

import { GET } from "./route";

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

describe("GET /api/cron/demo-accounts", () => {
  it("bans every demo account whose first login is 14+ days old", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1" }, { id: "u2" }]);
    prismaMock.user.update.mockResolvedValue({});

    const res = await GET(makeReq("Bearer sekret"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({ success: true, expiredCount: 2 });
    expect(prismaMock.cronRun.create).toHaveBeenCalled();
    expect(prismaMock.user.findMany).toHaveBeenCalledWith({
      where: {
        isDemo: true,
        banned: { not: true },
        demoFirstLoginAt: { lte: expect.any(Date) },
      },
      select: { id: true },
    });
    expect(prismaMock.user.update).toHaveBeenCalledTimes(2);
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: expect.objectContaining({ banned: true }),
    });
    expect(mockEvictUserSessions).toHaveBeenCalledTimes(2);
    expect(mockEvictUserSessions).toHaveBeenCalledWith("u1");
    expect(mockEvictUserSessions).toHaveBeenCalledWith("u2");
  });

  it("does nothing when no demo account has crossed 14 days", async () => {
    prismaMock.user.findMany.mockResolvedValue([]);

    const res = await GET(makeReq("Bearer sekret"));
    const body = await res.json();

    expect(body.expiredCount).toBe(0);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expect(mockEvictUserSessions).not.toHaveBeenCalled();
  });

  it("rejects a wrong secret (401)", async () => {
    const res = await GET(makeReq("Bearer nope"));
    expect(res.status).toBe(401);
    expect(prismaMock.user.findMany).not.toHaveBeenCalled();
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("rejects a missing secret env (401)", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const res = await GET(makeReq("Bearer sekret"));
    expect(res.status).toBe(401);
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("reports error to error.log and returns 500 when demo accounts cron throws", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-cron-demo-test-"));
    process.env.LOG_DIR = tmpDir;
    try {
      prismaMock.user.findMany.mockRejectedValue(new Error("query timed out"));
      const res = await GET(makeReq("Bearer sekret"));
      expect(res.status).toBe(500);

      const logFile = path.join(tmpDir, "error.log");
      expect(fs.existsSync(logFile)).toBe(true);
      const lines = fs.readFileSync(logFile, "utf8").trim().split("\n");
      const last = JSON.parse(lines.at(-1)!);
      expect(last.source).toBe("cron");
      expect(last.status).toBe(500);
      expect(last.route).toBe("GET /api/cron/demo-accounts");
    } finally {
      delete process.env.LOG_DIR;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
