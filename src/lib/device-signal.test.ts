import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("./prisma", () => ({ prisma: prismaMock }));

const { mockGetLimitForTier } = vi.hoisted(() => ({ mockGetLimitForTier: vi.fn() }));
vi.mock("./entitlements", () => ({
  getLimitForTier: mockGetLimitForTier,
  FEATURES: { DEVICE_LIMIT: "device_limit" },
}));

import {
  computeOverLimit,
  deviceKey,
  getDeviceOverLimit,
  getUserDeviceStats,
} from "./device-signal";

beforeEach(() => {
  resetPrismaMock();
  mockGetLimitForTier.mockReset();
});

describe("deviceKey", () => {
  it("returns deviceId when present", () => {
    expect(
      deviceKey({
        deviceId: "12345678-1234-4234-8234-123456789abc",
        userAgent: "Mozilla/5.0",
      }),
    ).toBe("12345678-1234-4234-8234-123456789abc");
  });

  it("falls back to ua:<userAgent> when deviceId is absent or null", () => {
    expect(
      deviceKey({
        deviceId: null,
        userAgent: "Mozilla/5.0 (iPhone)",
      }),
    ).toBe("ua:Mozilla/5.0 (iPhone)");
    expect(
      deviceKey({
        deviceId: undefined,
        userAgent: "Mozilla/5.0 (Android)",
      }),
    ).toBe("ua:Mozilla/5.0 (Android)");
  });

  it("returns null when both deviceId and userAgent are null, empty, or whitespace", () => {
    expect(deviceKey({ deviceId: null, userAgent: null })).toBeNull();
    expect(deviceKey({ deviceId: "", userAgent: "" })).toBeNull();
    expect(deviceKey({ deviceId: "   ", userAgent: "   " })).toBeNull();
    expect(deviceKey({})).toBeNull();
  });
});

describe("computeOverLimit", () => {
  it("free limit 1, 1 deviceId with 3 distinct IPs => NOT marked over limit", () => {
    const rows = [
      {
        userId: "u-free",
        ip: "1.1.1.1",
        deviceId: "d-1",
        userAgent: "Chrome",
      },
      {
        userId: "u-free",
        ip: "1.1.1.2",
        deviceId: "d-1",
        userAgent: "Chrome",
      },
      {
        userId: "u-free",
        ip: "1.1.1.3",
        deviceId: "d-1",
        userAgent: "Chrome",
      },
    ];
    const users = [
      { id: "u-free", role: "student", isDemo: false, tier: "free", paid: false, limit: 1 },
    ];
    const result = computeOverLimit(rows, users);
    expect(result).toEqual([]);
  });

  it("free limit 1, 2 deviceIds => marked over limit with deviceCount and ipCount", () => {
    const rows = [
      {
        userId: "u-free",
        ip: "1.1.1.1",
        deviceId: "d-1",
        userAgent: "Chrome",
      },
      {
        userId: "u-free",
        ip: "1.1.1.2",
        deviceId: "d-2",
        userAgent: "Safari",
      },
    ];
    const users = [
      { id: "u-free", role: "student", isDemo: false, tier: "free", paid: false, limit: 1 },
    ];
    const result = computeOverLimit(rows, users);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      userId: "u-free",
      deviceCount: 2,
      ipCount: 2,
      limit: 1,
      tier: "free",
      paid: false,
    });
  });

  it("missing deviceId but 2 different UA => counted as 2 devices", () => {
    const rows = [
      {
        userId: "u-free",
        ip: "1.1.1.1",
        deviceId: null,
        userAgent: "App/iOS",
      },
      {
        userId: "u-free",
        ip: "1.1.1.1",
        deviceId: null,
        userAgent: "App/Android",
      },
    ];
    const users = [
      { id: "u-free", role: "student", isDemo: false, tier: "free", paid: false, limit: 1 },
    ];
    const result = computeOverLimit(rows, users);
    expect(result).toHaveLength(1);
    expect(result[0].deviceCount).toBe(2);
  });

  it("deviceId null + UA null => not counted towards devices", () => {
    const rows = [
      {
        userId: "u-free",
        ip: "1.1.1.1",
        deviceId: null,
        userAgent: null,
      },
      {
        userId: "u-free",
        ip: "1.1.1.2",
        deviceId: null,
        userAgent: "",
      },
    ];
    const users = [
      { id: "u-free", role: "student", isDemo: false, tier: "free", paid: false, limit: 1 },
    ];
    const result = computeOverLimit(rows, users);
    expect(result).toEqual([]);
  });

  it("marks users when unique device count > limit; excludes admins and demo users", () => {
    const rows = [
      // user-free: 3 distinct devices, limit 2 => over limit
      { userId: "u-free", deviceId: "d1", ip: "1.1.1.1" },
      { userId: "u-free", deviceId: "d2", ip: "1.1.1.2" },
      { userId: "u-free", deviceId: "d3", ip: "1.1.1.3" },
      { userId: "u-free", deviceId: null, userAgent: null, ip: null },
      // user-prem-5: 5 distinct devices, limit 5 => not over limit
      { userId: "u-prem-5", deviceId: "d2-1", ip: "2.2.2.1" },
      { userId: "u-prem-5", deviceId: "d2-2", ip: "2.2.2.2" },
      { userId: "u-prem-5", deviceId: "d2-3", ip: "2.2.2.3" },
      { userId: "u-prem-5", deviceId: "d2-4", ip: "2.2.2.4" },
      { userId: "u-prem-5", deviceId: "d2-5", ip: "2.2.2.5" },
      // user-prem-6: 6 distinct devices, limit 5 => over limit
      { userId: "u-prem-6", deviceId: "d3-1", ip: "3.3.3.1" },
      { userId: "u-prem-6", deviceId: "d3-2", ip: "3.3.3.2" },
      { userId: "u-prem-6", deviceId: "d3-3", ip: "3.3.3.3" },
      { userId: "u-prem-6", deviceId: "d3-4", ip: "3.3.3.4" },
      { userId: "u-prem-6", deviceId: "d3-5", ip: "3.3.3.5" },
      { userId: "u-prem-6", deviceId: "d3-6", ip: "3.3.3.6" },
      // admin: 9 devices => excluded
      ...Array.from({ length: 9 }, (_, i) => ({
        userId: "u-admin",
        deviceId: `da-${i}`,
        ip: `4.4.4.${i}`,
      })),
      // demo: 9 devices => excluded
      ...Array.from({ length: 9 }, (_, i) => ({
        userId: "u-demo",
        deviceId: `dd-${i}`,
        ip: `5.5.5.${i}`,
      })),
    ];

    const users = [
      { id: "u-free", role: "student", isDemo: false, tier: "free", paid: false, limit: 2 },
      { id: "u-prem-5", role: "teacher", isDemo: false, tier: "premium", paid: true, limit: 5 },
      { id: "u-prem-6", role: "teacher", isDemo: false, tier: "premium", paid: true, limit: 5 },
      { id: "u-admin", role: "admin", isDemo: false, tier: "ultra", paid: true, limit: 2 },
      { id: "u-demo", role: "teacher", isDemo: true, tier: "ultra", paid: true, limit: 2 },
    ];

    const result = computeOverLimit(rows, users);

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      userId: "u-prem-6",
      deviceCount: 6,
      ipCount: 6,
      limit: 5,
      tier: "premium",
      paid: true,
    });
    expect(result[1]).toEqual({
      userId: "u-free",
      deviceCount: 3,
      ipCount: 3,
      limit: 2,
      tier: "free",
      paid: false,
    });
  });

  it("sorts by paid first, then descending by deviceCount", () => {
    const rows = [
      { userId: "u1", deviceId: "d1-1", ip: "1.1.1.1" },
      { userId: "u1", deviceId: "d1-2", ip: "1.1.1.2" },
      { userId: "u1", deviceId: "d1-3", ip: "1.1.1.3" }, // 3 devices, free, limit 2
      { userId: "u2", deviceId: "d2-1", ip: "2.1.1.1" },
      { userId: "u2", deviceId: "d2-2", ip: "2.1.1.2" },
      { userId: "u2", deviceId: "d2-3", ip: "2.1.1.3" },
      { userId: "u2", deviceId: "d2-4", ip: "2.1.1.4" }, // 4 devices, free, limit 2
      { userId: "u3", deviceId: "d3-1", ip: "3.1.1.1" },
      { userId: "u3", deviceId: "d3-2", ip: "3.1.1.2" },
      { userId: "u3", deviceId: "d3-3", ip: "3.1.1.3" }, // 3 devices, paid, limit 2
      { userId: "u4", deviceId: "d4-1", ip: "4.1.1.1" },
      { userId: "u4", deviceId: "d4-2", ip: "4.1.1.2" },
      { userId: "u4", deviceId: "d4-3", ip: "4.1.1.3" },
      { userId: "u4", deviceId: "d4-4", ip: "4.1.1.4" },
      { userId: "u4", deviceId: "d4-5", ip: "4.1.1.5" }, // 5 devices, paid, limit 2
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
      { userId: "u-1", ip: "1.1.1.1", deviceId: "d-1", userAgent: "Browser" },
      { userId: "u-1", ip: "1.1.1.2", deviceId: "d-2", userAgent: "Browser" },
      { userId: "u-1", ip: "1.1.1.3", deviceId: "d-3", userAgent: "Browser" },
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
      },
      select: { userId: true, ip: true, deviceId: true, userAgent: true },
    });

    expect(result.count).toBe(1);
    expect(result.top).toEqual([
      {
        userId: "u-1",
        name: "User One",
        email: "one@test.com",
        deviceCount: 3,
        ipCount: 3,
        limit: 2,
        tier: "free",
        paid: false,
      },
    ]);
  });
});

describe("getUserDeviceStats", () => {
  it("returns 24h deviceCount24h, ipCount24h, limit, tier, and lastWarningAt ISO string", async () => {
    const now = new Date("2026-11-13T10:00:00.000Z");
    const warningDate = new Date("2026-11-12T15:30:00.000Z");

    prismaMock.loginEvent.findMany.mockResolvedValue([
      { ip: "10.0.0.1", deviceId: "d-1", userAgent: "UA1" },
      { ip: "10.0.0.2", deviceId: "d-2", userAgent: "UA2" },
      { ip: "10.0.0.1", deviceId: "d-1", userAgent: "UA1" }, // Duplicate device & IP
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
      },
      select: { ip: true, deviceId: true, userAgent: true },
    });

    expect(stats).toEqual({
      deviceCount24h: 2,
      ipCount24h: 2,
      limit: 5,
      tier: "premium",
      lastWarningAt: warningDate.toISOString(),
    });
  });
});
