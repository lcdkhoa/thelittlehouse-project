import type { Metadata } from "next";
import { Suspense } from "react";
import { getAdminBadges } from "@/lib/admin-overview";
import { getLatestHealthSummary, resolveLiveHealthSummary } from "@/lib/health";
import { pageTitleFromKey } from "@/lib/page-metadata";
import HealthView from "./HealthView";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.health.title");
}

export default async function AdminHealthPage() {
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

  return (
    <Suspense fallback={null}>
      <HealthView
        initialSummary={summary}
        version={version}
        uptimeSec={uptimeSec}
        errorBadgeCount={errorBadgeCount}
      />
    </Suspense>
  );
}
