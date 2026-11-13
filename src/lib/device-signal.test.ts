import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("./prisma", () => ({ prisma: prismaMock }));

const { mockGetLimitForTier } = vi.hoisted(() => ({ mockGetLimitForTier: vi.fn() }));
vi.mock("./entitlements", () => ({
  getLimitForTier: mockGetLimitForTier,
  FEATURES: { DEVICE_LIMIT: "device_limit" },
}));

import { computeOverLimit, getDeviceOverLimit, getUserDeviceStats } from "./device-signal";

beforeEach(() => {
  resetPrismaMock();
  mockGetLimitForTier.mockReset();
});

describe("computeOverLimit", () => {
  it("marks users when unique IP count > limit; excludes admins and demo users", () => {
    const rows = [
      // user-free: 3 distinct IPs, limit 2 => over limit
      { userId: "u-free", ip: "1.1.1.1" },
      { userId: "u-free", ip: "1.1.1.2" },
      { userId: "u-free", ip: "1.1.1.3" },
      { userId: "u-free", ip: null },
      // user-prem-5: 5 distinct IPs, limit 5 => not over limit
      { userId: "u-prem-5", ip: "2.2.2.1" },
      { userId: "u-prem-5", ip: "2.2.2.2" },
      { userId: "u-prem-5", ip: "2.2.2.3" },
      { userId: "u-prem-5", ip: "2.2.2.4" },
      { userId: "u-prem-5", ip: "2.2.2.5" },
      // user-prem-6: 6 distinct IPs, limit 5 => over limit
      { userId: "u-prem-6", ip: "3.3.3.1" },
      { userId: "u-prem-6", ip: "3.3.3.2" },
      { userId: "u-prem-6", ip: "3.3.3.3" },
      { userId: "u-prem-6", ip: "3.3.3.4" },
      { userId: "u-prem-6", ip: "3.3.3.5" },
      { userId: "u-prem-6", ip: "3.3.3.6" },
      // admin: 9 IPs => excluded
      ...Array.from({ length: 9 }, (_, i) => ({ userId: "u-admin", ip: `4.4.4.${i}` })),
      // demo: 9 IPs => excluded
      ...Array.from({ length: 9 }, (_, i) => ({ userId: "u-demo", ip: `5.5.5.${i}` })),
    ];

    const users = [
      { id: "u-free", role: "student", isDemo: false, tier: "free", paid: false, limit: 2 },
      { id: "u-prem-5", role: "teacher", isDemo: false, tier: "premium", paid: true, limit: 5 },
      { id: "u-prem-6", role: "teacher", isDemo: false, tier: "premium", paid: true, limit: 5 },
      { id: "u-admin", role: "admin", isDemo: false, tier: "ultra", paid: true, limit: 2 },
      { id: "u-demo", role: "teacher", isDemo: true, tier: "ultra", paid: true, limit: 2 },
    ];

    const result = computeOverLimit(rows, users);

    // Only u-prem-6 and u-free are over limit.
    // Paid (u-prem-6) must sort before non-paid (u-free).
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      userId: "u-prem-6",
      ipCount: 6,
      limit: 5,
      tier: "premium",
      paid: true,
    });
    expect(result[1]).toEqual({
      userId: "u-free",
      ipCount: 3,
      limit: 2,
      tier: "free",
      paid: false,
    });
  });

  it("sorts by paid first, then descending by ipCount", () => {
    const rows = [
      { userId: "u1", ip: "1.1.1.1" },
      { userId: "u1", ip: "1.1.1.2" },
      { userId: "u1", ip: "1.1.1.3" }, // 3 IPs, free, limit 2
      { userId: "u2", ip: "2.1.1.1" },
      { userId: "u2", ip: "2.1.1.2" },
      { userId: "u2", ip: "2.1.1.3" },
      { userId: "u2", ip: "2.1.1.4" }, // 4 IPs, free, limit 2
      { userId: "u3", ip: "3.1.1.1" },
      { userId: "u3", ip: "3.1.1.2" },
      { userId: "u3", ip: "3.1.1.3" }, // 3 IPs, paid, limit 2
      { userId: "u4", ip: "4.1.1.1" },
      { userId: "u4", ip: "4.1.1.2" },
      { userId: "u4", ip: "4.1.1.3" },
      { userId: "u4", ip: "4.1.1.4" },
      { userId: "u4", ip: "4.1.1.5" }, // 5 IPs, paid, limit 2
    ];

    const users = [
      { id: "u1", role: "student", isDemo: false, tier: "free", paid: false, limit: 2 },
      { id: "u2", role: "student", isDemo: false, tier: "free", paid: false, limit: 2 },
      { id: "u3", role: "teacher", isDemo: false, tier: "premium", paid: true, limit: 2 },
      { id: "u4", role: "teacher", isDemo: false, tier: "ultra", paid: true, limit: 2 },
    ];

    const result = computeOverLimit(rows, users);
    expect(result.map((r) => r.userId)).toEqual(["u4", "u3", "u2", "u1"]);
  });
});

describe("getDeviceOverLimit", () => {
  it("queries 24h window, calculates limits, and caps top list at 5", async () => {
    const now = new Date("2026-11-13T10:00:00.000Z");

    prismaMock.loginEvent.findMany.mockResolvedValue([
      { userId: "u-1", ip: "1.1.1.1" },
      { userId: "u-1", ip: "1.1.1.2" },
      { userId: "u-1", ip: "1.1.1.3" },
    ]);

    prismaMock.user.findMany.mockResolvedValue([
      {
        id: "u-1",
        name: "User One",
        email: "one@test.com",
        role: "student",
        isDemo: false,
        tier: "free",
        tierExpiresAt: null,
      },
    ]);

    mockGetLimitForTier.mockResolvedValue(2);

    const result = await getDeviceOverLimit(now);

    expect(prismaMock.loginEvent.findMany).toHaveBeenCalledWith({
      where: {
        createdAt: { gte: new Date("2026-11-12T10:00:00.000Z") },
        ip: { not: null },
      },
      select: { userId: true, ip: true },
    });

    expect(result.count).toBe(1);
    expect(result.top).toEqual([
      {
        userId: "u-1",
        name: "User One",
        email: "one@test.com",
        ipCount: 3,
        limit: 2,
        tier: "free",
        paid: false,
      },
    ]);
  });
});

describe("getUserDeviceStats", () => {
  it("returns 24h ipCount, limit, tier, and lastWarningAt ISO string", async () => {
    const now = new Date("2026-11-13T10:00:00.000Z");
    const warningDate = new Date("2026-11-12T15:30:00.000Z");

    prismaMock.loginEvent.findMany.mockResolvedValue([
      { ip: "10.0.0.1" },
      { ip: "10.0.0.2" },
      { ip: "10.0.0.1" }, // Duplicate IP
    ]);

    prismaMock.user.findUnique.mockResolvedValue({
      tier: "premium",
      tierExpiresAt: null,
    });

    prismaMock.adminAuditLog.findFirst.mockResolvedValue({
      createdAt: warningDate,
    });

    mockGetLimitForTier.mockResolvedValue(5);

    const stats = await getUserDeviceStats("u-user", now);

    expect(prismaMock.loginEvent.findMany).toHaveBeenCalledWith({
      where: {
        userId: "u-user",
        createdAt: { gte: new Date("2026-11-12T10:00:00.000Z") },
        ip: { not: null },
      },
      select: { ip: true },
    });

    expect(stats).toEqual({
      ipCount24h: 2,
      limit: 5,
      tier: "premium",
      lastWarningAt: warningDate.toISOString(),
    });
  });
});
