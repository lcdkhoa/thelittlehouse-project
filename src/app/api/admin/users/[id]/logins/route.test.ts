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

const { mockGetUserDeviceStats } = vi.hoisted(() => ({ mockGetUserDeviceStats: vi.fn() }));
vi.mock("@/lib/device-signal", () => ({ getUserDeviceStats: mockGetUserDeviceStats }));

import { GET } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";

const mockedRequireAdmin = vi.mocked(requireAdmin);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "u-target" }) };
const admin = { id: "admin-1", email: "admin@test.com" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue(admin as never);
  mockGetUserDeviceStats.mockResolvedValue({
    deviceCount24h: 3,
    ipCount24h: 3,
    limit: 2,
    tier: "free",
    lastWarningAt: "2026-11-12T10:00:00.000Z",
  });
});

describe("GET /api/admin/users/[id]/logins", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("rejects unauthenticated requests (401)", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(401, "Unauthorized"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(401);
  });

  it("rejects non-admin roles (403)", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("returns 404 when user is not found", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("returns stats and 30-day login events on success with deviceShort instead of full deviceId", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: "u-target", email: "target@test.com" });
    const createdAt = new Date("2026-11-13T03:00:00.000Z");
    const mockEvents = [
      {
        id: "le-1",
        userId: "u-target",
        ip: "1.2.3.4",
        userAgent: "Browser 1",
        deviceId: "12345678-1234-4234-8234-123456789abc",
        method: "password",
        createdAt,
      },
      {
        id: "le-2",
        userId: "u-target",
        ip: "1.2.3.5",
        userAgent: "Browser 2",
        deviceId: null,
        method: "google",
        createdAt,
      },
    ];
    prismaMock.loginEvent.findMany.mockResolvedValue(mockEvents);

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-13T05:00:00.000Z"));

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.stats).toEqual({
      deviceCount24h: 3,
      ipCount24h: 3,
      limit: 2,
      tier: "free",
      lastWarningAt: "2026-11-12T10:00:00.000Z",
    });
    expect(body.data.items).toEqual([
      {
        id: "le-1",
        userId: "u-target",
        ip: "1.2.3.4",
        userAgent: "Browser 1",
        deviceShort: "123456",
        method: "password",
        createdAt: createdAt.toISOString(),
      },
      {
        id: "le-2",
        userId: "u-target",
        ip: "1.2.3.5",
        userAgent: "Browser 2",
        deviceShort: null,
        method: "google",
        createdAt: createdAt.toISOString(),
      },
    ]);
    expect(body.data.items[0]).not.toHaveProperty("deviceId");

    expect(prismaMock.loginEvent.findMany).toHaveBeenCalledWith({
      where: {
        userId: "u-target",
        createdAt: { gte: new Date("2026-10-14T05:00:00.000Z") },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
  });
});
