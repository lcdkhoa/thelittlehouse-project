import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET /api/cron/notifications-cleanup — CRON_SECRET-guarded cleanup.
 * Mocks the cleanup helper; uses vi.stubEnv for the secret.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/notifications", () => ({ cleanupExpiredNotifications: vi.fn() }));
// api-helpers transitively imports @/lib/auth → auth-server → prisma; mock it so
// the module graph doesn't require a live DATABASE_URL at import time.
vi.mock("@/lib/auth", () => {
  class AuthError extends Error {}
  return { AuthError };
});

import { GET } from "./route";
import { cleanupExpiredNotifications } from "@/lib/notifications";

const mockedCleanup = vi.mocked(cleanupExpiredNotifications);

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

describe("GET /api/cron/notifications-cleanup", () => {
  it("deletes expired notifications when authorized", async () => {
    mockedCleanup.mockResolvedValue(7);
    const res = await GET(makeReq("Bearer sekret"));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual({ deleted: 7 });
    expect(prismaMock.cronRun.create).toHaveBeenCalled();
  });

  it("rejects a wrong secret (401)", async () => {
    const res = await GET(makeReq("Bearer nope"));
    expect(res.status).toBe(401);
    expect(mockedCleanup).not.toHaveBeenCalled();
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("rejects when CRON_SECRET is unset (401)", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const res = await GET(makeReq("Bearer sekret"));
    expect(res.status).toBe(401);
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });
});
