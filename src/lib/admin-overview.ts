import "server-only";

import {
  ADMIN_SIGNAL_THRESHOLDS,
  SIGNAL_ORDER,
  signalTone,
  type SignalKey,
  type SignalTone,
} from "@/lib/admin-overview-core";
import { getDeviceOverLimit } from "@/lib/device-signal";
import { getLatestHealthSummary, resolveLiveHealthSummary, type HealthSummary } from "@/lib/health";
import { getLogDir } from "@/lib/observability";
import { deriveStatus, needsAttention } from "@/lib/observability/issue-status";
import { groupErrors, readLogLinesWithMeta } from "@/lib/observability/log-reader";
import { prisma } from "@/lib/prisma";
import { addDays, graceCutoff } from "@/lib/subscription-core";

export interface RoleSplit {
  total: number;
  student: number;
  teacher: number;
}

export interface RecentSignup {
  id: string;
  name: string | null;
  email: string;
  role: "student" | "teacher" | "admin";
  createdAt: string;
  emailVerified: boolean;
  roleChosen: boolean;
  courseCount: number | null;
  hasPaid: boolean | null;
}

export interface AdminOverview {
  generatedAt: string;
  system: HealthSummary | null;
  kpis: {
    signups7d: RoleSplit;
    signups30d: RoleSplit;
    demo30d: number;
    paid30d: number;
    canceled30d: number;
    pendingOrders: number;
    users: number;
    courses: number;
  };
  recentSignups: RecentSignup[];
  teacherFunnel30d: { signedUp: number; withCourse: number; paid: number };
  recentAdminActions: {
    id: string;
    action: string;
    actorEmail: string;
    targetLabel: string | null;
    createdAt: string;
  }[];
  todo: { stalePendingOrders: number; certRevocationsPending: number };
  signals: { key: SignalKey; count: number; tone: SignalTone }[];
  deviceOverLimitTop: {
    id: string;
    name: string | null;
    email: string;
    deviceCount: number;
    ipCount: number;
    limit: number;
    tier: string;
  }[];
}

const H = 3_600_000;
const D = 24 * H;

type CountValue = number | { _all?: number };

interface RoleGroup {
  role: string | null;
  _count?: CountValue;
}

interface TeacherGroup {
  ownerId?: string | null;
  userId?: string | null;
  _count?: CountValue;
}

interface RecentSignupRow {
  id: string;
  name: string | null;
  email: string;
  role: string | null;
  createdAt: Date;
  emailVerified: boolean;
  roleChosenAt: Date | null;
}

function countOf(value: CountValue | undefined): number {
  if (typeof value === "number") return value;
  return value?._all ?? 0;
}

function emptyRoleSplit(): RoleSplit {
  return { total: 0, student: 0, teacher: 0 };
}

function toRoleSplit(groups: readonly RoleGroup[]): RoleSplit {
  const split = emptyRoleSplit();
  for (const group of groups) {
    const count = countOf(group._count);
    split.total += count;
    if (group.role === "student") split.student += count;
    if (group.role === "teacher") split.teacher += count;
  }
  return split;
}

function normaliseRole(role: string | null): RecentSignup["role"] {
  if (role === "admin") return "admin";
  if (role === "teacher") return "teacher";
  return "student";
}

async function getTeacherStats(ids: string[]): Promise<{
  courseCounts: Map<string, number>;
  paidUsers: Set<string>;
}> {
  if (ids.length === 0) {
    return { courseCounts: new Map(), paidUsers: new Set() };
  }

  const [courseGroups, orderGroups] = await Promise.all([
    prisma.course.groupBy({
      by: ["ownerId"],
      where: { ownerId: { in: ids } },
      _count: true,
    }),
    prisma.order.groupBy({
      by: ["userId"],
      where: { userId: { in: ids }, status: "PAID" },
      _count: true,
    }),
  ]);

  const courseCounts = new Map<string, number>();
  for (const group of courseGroups as unknown as TeacherGroup[]) {
    if (!group.ownerId) continue;
    courseCounts.set(group.ownerId, countOf(group._count));
  }

  const paidUsers = new Set<string>();
  for (const group of orderGroups as unknown as TeacherGroup[]) {
    if (!group.userId) continue;
    if (countOf(group._count) > 0) paidUsers.add(group.userId);
  }

  return { courseCounts, paidUsers };
}

export async function getAdminOverview(now: Date): Promise<AdminOverview> {
  const nowMs = now.getTime();
  const sevenDaysAgo = new Date(nowMs - 7 * D);
  const thirtyDaysAgo = new Date(nowMs - 30 * D);
  const pendingOrderCutoff = new Date(nowMs - ADMIN_SIGNAL_THRESHOLDS.pendingOrderHours * H);
  const uploadStuckCutoff = new Date(nowMs - ADMIN_SIGNAL_THRESHOLDS.uploadStuckHours * H);
  const transcriptRunningCutoff = new Date(
    nowMs - ADMIN_SIGNAL_THRESHOLDS.transcriptRunningMinutes * 60_000,
  );
  const transcriptFailedCutoff = new Date(nowMs - ADMIN_SIGNAL_THRESHOLDS.transcriptFailedDays * D);
  const unverifiedCutoff = new Date(nowMs - ADMIN_SIGNAL_THRESHOLDS.unverifiedDays * D);
  const paidPastExpiryCutoff = addDays(
    graceCutoff(now),
    -ADMIN_SIGNAL_THRESHOLDS.paidPastExpiryDays,
  );
  const impersonationCutoff = new Date(nowMs - ADMIN_SIGNAL_THRESHOLDS.impersonationHours * H);

  const [
    signups7dGroups,
    signups30dGroups,
    demo30d,
    paid30d,
    canceled30d,
    pendingOrders,
    users,
    courses,
    recentSignupRows,
    teacherRows,
    recentAdminActionRows,
    stalePendingOrders,
    certRevocationsPending,
    paidPastExpiry,
    uploadStuck,
    transcriptFailed,
    transcriptRunning,
    impersonation24h,
    unverified,
    roleNotChosen,
    banned,
  ] = await Promise.all([
    prisma.user.groupBy({
      by: ["role"],
      where: { createdAt: { gte: sevenDaysAgo }, isDemo: false },
      _count: true,
    }),
    prisma.user.groupBy({
      by: ["role"],
      where: { createdAt: { gte: thirtyDaysAgo }, isDemo: false },
      _count: true,
    }),
    prisma.user.count({
      where: { createdAt: { gte: thirtyDaysAgo }, isDemo: true },
    }),
    prisma.order.count({
      where: { status: "PAID", paidAt: { gte: thirtyDaysAgo } },
    }),
    prisma.order.count({
      where: { status: "CANCELED", createdAt: { gte: thirtyDaysAgo } },
    }),
    prisma.order.count({ where: { status: "PENDING" } }),
    prisma.user.count(),
    prisma.course.count(),
    prisma.user.findMany({
      where: { isDemo: false },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        emailVerified: true,
        roleChosenAt: true,
      },
    }),
    prisma.user.findMany({
      where: {
        isDemo: false,
        role: "teacher",
        createdAt: { gte: thirtyDaysAgo },
      },
      select: { id: true },
      take: 500,
    }),
    prisma.adminAuditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        action: true,
        actorEmail: true,
        targetLabel: true,
        createdAt: true,
      },
    }),
    prisma.order.count({
      where: { status: "PENDING", createdAt: { lt: pendingOrderCutoff } },
    }),
    prisma.certRevocationRequest.count({ where: { status: "pending" } }),
    prisma.user.count({
      where: {
        tier: { not: "free" },
        tierExpiresAt: { lt: paidPastExpiryCutoff },
      },
    }),
    prisma.mediaAsset.count({
      where: { status: "UPLOADING", createdAt: { lt: uploadStuckCutoff } },
    }),
    prisma.mediaAsset.count({
      where: {
        transcriptStatus: "FAILED",
        updatedAt: { gte: transcriptFailedCutoff },
      },
    }),
    prisma.mediaAsset.count({
      where: {
        transcriptStatus: "RUNNING",
        transcriptRequestedAt: { lt: transcriptRunningCutoff },
      },
    }),
    prisma.adminAuditLog.count({
      where: {
        action: "impersonate.start",
        createdAt: { gte: impersonationCutoff },
      },
    }),
    prisma.user.count({
      where: { emailVerified: false, createdAt: { lt: unverifiedCutoff } },
    }),
    prisma.user.count({ where: { roleChosenAt: null, isDemo: false } }),
    prisma.user.count({ where: { banned: true } }),
  ]);

  const recentSignups: RecentSignup[] = (recentSignupRows as unknown as RecentSignupRow[]).map(
    (row) => {
      const role = normaliseRole(row.role);
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        role,
        createdAt: row.createdAt.toISOString(),
        emailVerified: Boolean(row.emailVerified),
        roleChosen: row.roleChosenAt !== null,
        courseCount: null,
        hasPaid: null,
      };
    },
  );

  const recentTeacherIds = recentSignups
    .filter((signup) => signup.role === "teacher")
    .map((signup) => signup.id);
  const funnelTeacherIds = teacherRows.map((teacher) => teacher.id);

  const [recentTeacherStats, funnelTeacherStats] = await Promise.all([
    getTeacherStats(recentTeacherIds),
    getTeacherStats(funnelTeacherIds),
  ]);

  for (const signup of recentSignups) {
    if (signup.role !== "teacher") continue;
    signup.courseCount = recentTeacherStats.courseCounts.get(signup.id) ?? 0;
    signup.hasPaid = recentTeacherStats.paidUsers.has(signup.id);
  }

  let withCourse = 0;
  let paid = 0;
  for (const id of funnelTeacherIds) {
    if ((funnelTeacherStats.courseCounts.get(id) ?? 0) > 0) withCourse += 1;
    if (funnelTeacherStats.paidUsers.has(id)) paid += 1;
  }

  const transcriptIssues = transcriptFailed + transcriptRunning;

  let deviceOverLimitCount = 0;
  let deviceOverLimitTop: {
    id: string;
    name: string | null;
    email: string;
    deviceCount: number;
    ipCount: number;
    limit: number;
    tier: string;
  }[] = [];
  try {
    const deviceRes = await getDeviceOverLimit(now);
    deviceOverLimitCount = deviceRes.count;
    deviceOverLimitTop = deviceRes.top.map((t) => ({
      id: t.userId,
      name: t.name,
      email: t.email,
      deviceCount: t.deviceCount,
      ipCount: t.ipCount,
      limit: t.limit,
      tier: t.tier,
    }));
  } catch {
    // fallback count 0, top []
  }

  const signalCounts: Record<SignalKey, number> = {
    paidPastExpiry,
    stalePendingOrders,
    uploadStuck,
    transcriptIssues,
    deviceOverLimit: deviceOverLimitCount,
    impersonation24h,
    unverified,
    roleNotChosen,
    banned,
  };

  let system: HealthSummary | null = null;
  try {
    const raw = await getLatestHealthSummary();
    system = await resolveLiveHealthSummary(raw, now);
  } catch {
    system = null;
  }

  return {
    generatedAt: now.toISOString(),
    system,
    kpis: {
      signups7d: toRoleSplit(signups7dGroups as unknown as RoleGroup[]),
      signups30d: toRoleSplit(signups30dGroups as unknown as RoleGroup[]),
      demo30d,
      paid30d,
      canceled30d,
      pendingOrders,
      users,
      courses,
    },
    recentSignups,
    teacherFunnel30d: {
      signedUp: funnelTeacherIds.length,
      withCourse,
      paid,
    },
    recentAdminActions: recentAdminActionRows.map((action) => ({
      id: action.id,
      action: action.action,
      actorEmail: action.actorEmail,
      targetLabel: action.targetLabel,
      createdAt: action.createdAt.toISOString(),
    })),
    todo: { stalePendingOrders, certRevocationsPending },
    signals: SIGNAL_ORDER.map((key) => ({
      key,
      count: signalCounts[key],
      tone: signalTone(key, signalCounts[key]),
    })),
    deviceOverLimitTop,
  };
}

export async function getAdminBadges(
  now: Date,
): Promise<{ certificates: number; orders: number; health: number }> {
  const stalePendingCutoff = new Date(
    now.getTime() - ADMIN_SIGNAL_THRESHOLDS.pendingOrderHours * H,
  );
  const [stalePendingOrders, certRevocationsPending] = await Promise.all([
    prisma.order.count({
      where: { status: "PENDING", createdAt: { lt: stalePendingCutoff } },
    }),
    prisma.certRevocationRequest.count({ where: { status: "pending" } }),
  ]);

  let health = 0;
  try {
    const logDir = getLogDir();
    const { lines, truncatedBefore } = readLogLinesWithMeta(logDir, "error.log");
    const groups = groupErrors(lines, now, { truncatedBefore });
    const cutoff24h = now.getTime() - 24 * H;
    const recent24hGroups = groups.filter((g) => {
      const t = Date.parse(g.lastSeen);
      return Number.isFinite(t) && t >= cutoff24h;
    });
    if (recent24hGroups.length > 0) {
      const fps = recent24hGroups.map((g) => g.fp);
      const issues = await prisma.errorIssue.findMany({
        where: { fingerprint: { in: fps } },
        select: { fingerprint: true, status: true, resolvedAt: true },
      });
      const issueMap = new Map<
        string,
        { status: "OPEN" | "RESOLVED" | "IGNORED"; resolvedAt: Date | null }
      >();
      for (const i of issues) {
        issueMap.set(i.fingerprint, i);
      }
      for (const g of recent24hGroups) {
        const issue = issueMap.get(g.fp) ?? null;
        const status = deriveStatus(issue, new Date(g.lastSeen));
        if (needsAttention(status)) {
          health += 1;
        }
      }
    }
  } catch {
    health = 0;
  }

  return { certificates: certRevocationsPending, orders: stalePendingOrders, health };
}
