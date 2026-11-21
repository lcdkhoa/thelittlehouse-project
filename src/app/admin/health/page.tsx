import type { Metadata } from "next";
import { Suspense } from "react";
import { getAdminBadges } from "@/lib/admin-overview";
import { getLatestHealthSummary, resolveLiveHealthSummary } from "@/lib/health";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import { requireAdminPage } from "@/lib/admin-page-guard";
import HealthView from "./HealthView";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.health.title");
}

export default async function AdminHealthPage() {
  await requireAdminPage();
  const rawSummary = await getLatestHealthSummary();
  const now = new Date();
  const summary = await resolveLiveHealthSummary(rawSummary, now);
  let errorBadgeCount = summary?.errors24h.needsAttention ?? 0;
  try {
    const badges = await getAdminBadges(now);
    errorBadgeCount = badges.health;
  } catch {
    // on error fallback to snapshot errors24h
  }
  const version = process.env.NEXT_PUBLIC_APP_VERSION ?? "dev";
  const uptimeSec = Math.floor(process.uptime());

  let emptyReason: "never" | "failing" = "never";
  let lastFailedAt: string | undefined;
  if (!summary) {
    try {
      const lastRun = await prisma.cronRun.findFirst({
        where: { name: "health-check", finishedAt: { not: null } },
        orderBy: { startedAt: "desc" },
        select: { startedAt: true, ok: true },
      });
      if (lastRun && lastRun.ok === false) {
        emptyReason = "failing";
        lastFailedAt = lastRun.startedAt.toISOString();
      }
    } catch {
      // keep "never" on DB error
    }
  }

  return (
    <Suspense fallback={null}>
      <HealthView
        initialSummary={summary}
        version={version}
        uptimeSec={uptimeSec}
        errorBadgeCount={errorBadgeCount}
        emptyReason={emptyReason}
        lastFailedAt={lastFailedAt}
      />
    </Suspense>
  );
}
