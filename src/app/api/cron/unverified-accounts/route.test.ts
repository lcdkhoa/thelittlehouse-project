import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET /api/cron/unverified-accounts — CRON_SECRET-guarded deletion of
 * accounts that stay unverified past the 72-hour TTL.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
// api-helpers transitively imports @/lib/auth → auth-server → prisma; mock it so
// the module graph doesn't require a live DATABASE_URL at import time.
vi.mock("@/lib/auth", () => {
  class AuthError extends Error {}
  return { AuthError };
});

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
  prismaMock.user.deleteMany.mockResolvedValue({ count: 0 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("GET /api/cron/unverified-accounts", () => {
  it("401 without cron authorization", async () => {
    const res = await GET(makeReq());

    expect(res.status).toBe(401);
    expect(prismaMock.user.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("deletes only unverified non-admin users older than 72 hours", async () => {
    vi.useFakeTimers();
    const now = new Date("2026-01-01T12:00:00.000Z");
    vi.setSystemTime(now);

    const res = await GET(makeReq("Bearer sekret"));

    expect(res.status).toBe(200);
    expect(prismaMock.user.deleteMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.user.deleteMany.mock.calls[0]?.[0]).toEqual({
      where: {
        emailVerified: false,
        createdAt: { lt: new Date(now.getTime() - 72 * 60 * 60 * 1000) },
        role: { not: "admin" },
        courses: { none: {} },
        enrollments: { none: {} },
        orders: { none: {} },
        progress: { none: {} },
        submissions: { none: {} },
        quizAttempts: { none: {} },
      },
    });
  });

  it("returns the deleted count", async () => {
    prismaMock.user.deleteMany.mockResolvedValue({ count: 4 });

    const res = await GET(makeReq("Bearer sekret"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ deleted: 4 });
  });
});
