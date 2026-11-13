import type { Metadata } from "next";
import { Suspense } from "react";
import { getLatestHealthSummary } from "@/lib/health";
import { pageTitleFromKey } from "@/lib/page-metadata";
import HealthView from "./HealthView";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.health.title");
}

export default async function AdminHealthPage() {
  const summary = await getLatestHealthSummary();
  const version = process.env.NEXT_PUBLIC_APP_VERSION ?? "dev";
  const uptimeSec = Math.floor(process.uptime());

  return (
    <Suspense fallback={null}>
      <HealthView initialSummary={summary} version={version} uptimeSec={uptimeSec} />
    </Suspense>
  );
}
