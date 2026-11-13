import "server-only";

import { prisma } from "./prisma";
import { effectiveTier } from "./subscription-core";
import { getLimitForTier } from "./entitlements";
import { FEATURES } from "@/configs/features";

export interface DeviceOverLimit {
  userId: string;
  deviceCount: number;
  ipCount: number;
  limit: number;
  tier: string;
  paid: boolean;
}

export function deviceKey(row: {
  deviceId?: string | null;
  userAgent?: string | null;
}): string | null {
  const d = row.deviceId?.trim();
  if (d) return d;
  const ua = row.userAgent?.trim();
  if (ua) return `ua:${ua}`;
  return null;
}

export function computeOverLimit(
  rows: {
    userId: string;
    ip?: string | null;
    deviceId?: string | null;
    userAgent?: string | null;
  }[],
  users: {
    id: string;
    role: string | null;
    isDemo: boolean;
    tier: string;
    paid: boolean;
    limit: number;
  }[],
): DeviceOverLimit[] {
  const ipMap = new Map<string, Set<string>>();
  const deviceMap = new Map<string, Set<string>>();

  for (const row of rows) {
    if (row.ip) {
      const trimmedIp = row.ip.trim();
      if (trimmedIp) {
        let ipSet = ipMap.get(row.userId);
        if (!ipSet) {
          ipSet = new Set();
          ipMap.set(row.userId, ipSet);
        }
        ipSet.add(trimmedIp);
      }
    }

    const key = deviceKey(row);
    if (key) {
      let devSet = deviceMap.get(row.userId);
      if (!devSet) {
        devSet = new Set();
        deviceMap.set(row.userId, devSet);
      }
      devSet.add(key);
    }
  }

  const overLimits: DeviceOverLimit[] = [];
  for (const u of users) {
    if (u.role === "admin" || u.isDemo) continue;
    const deviceCount = deviceMap.get(u.id)?.size ?? 0;
    const ipCount = ipMap.get(u.id)?.size ?? 0;
    if (deviceCount > u.limit) {
      overLimits.push({
        userId: u.id,
        deviceCount,
        ipCount,
        limit: u.limit,
        tier: u.tier,
        paid: u.paid,
      });
    }
  }

  return overLimits.sort((a, b) => {
    if (a.paid !== b.paid) return a.paid ? -1 : 1;
    if (b.deviceCount !== a.deviceCount) return b.deviceCount - a.deviceCount;
    return a.userId.localeCompare(b.userId);
  });
}

export async function getDeviceOverLimit(
  now: Date,
): Promise<{ count: number; top: (DeviceOverLimit & { name: string | null; email: string })[] }> {
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const rows = await prisma.loginEvent.findMany({
    where: {
      createdAt: { gte: since24h },
    },
    select: { userId: true, ip: true, deviceId: true, userAgent: true },
  });

  const userIds = [...new Set(rows.map((r) => r.userId))];
  if (userIds.length === 0) {
    return { count: 0, top: [] };
  }

  const userRows = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isDemo: true,
      tier: true,
      tierExpiresAt: true,
    },
  });

  const tierLimitCache = new Map<string, number>();
  const usersForCompute = await Promise.all(
    userRows.map(async (u) => {
      const effTier = effectiveTier(u.tier, u.tierExpiresAt, now);
      let limit = tierLimitCache.get(effTier);
      if (limit === undefined) {
        limit = await getLimitForTier(effTier, FEATURES.DEVICE_LIMIT);
        tierLimitCache.set(effTier, limit);
      }
      return {
        id: u.id,
        role: u.role,
        isDemo: u.isDemo,
        tier: effTier,
        paid: effTier !== "free",
        limit,
      };
    }),
  );

  const overLimits = computeOverLimit(rows, usersForCompute);
  const userMap = new Map(userRows.map((u) => [u.id, u]));
  const top = overLimits.slice(0, 5).map((ol) => {
    const u = userMap.get(ol.userId);
    return {
      ...ol,
      name: u?.name ?? null,
      email: u?.email ?? "",
    };
  });

  return { count: overLimits.length, top };
}

export async function getUserDeviceStats(
  userId: string,
  now: Date,
): Promise<{
  deviceCount24h: number;
  ipCount24h: number;
  limit: number;
  tier: string;
  lastWarningAt: string | null;
}> {
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const [rows, user, lastWarning] = await Promise.all([
    prisma.loginEvent.findMany({
      where: {
        userId,
        createdAt: { gte: since24h },
      },
      select: { ip: true, deviceId: true, userAgent: true },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { tier: true, tierExpiresAt: true },
    }),
    prisma.adminAuditLog.findFirst({
      where: {
        targetId: userId,
        action: "user.login_warning",
      },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);

  const distinctIps = new Set(
    rows.map((r) => r.ip?.trim()).filter((ip): ip is string => Boolean(ip && ip.length > 0)),
  );
  const distinctDevices = new Set(
    rows.map((r) => deviceKey(r)).filter((k): k is string => Boolean(k)),
  );
  const effTier = user ? effectiveTier(user.tier, user.tierExpiresAt, now) : "free";
  const limit = await getLimitForTier(effTier, FEATURES.DEVICE_LIMIT);

  return {
    deviceCount24h: distinctDevices.size,
    ipCount24h: distinctIps.size,
    limit,
    tier: effTier,
    lastWarningAt: lastWarning?.createdAt ? lastWarning.createdAt.toISOString() : null,
  };
}
