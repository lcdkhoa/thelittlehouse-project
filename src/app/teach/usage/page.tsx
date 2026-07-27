import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getUsageSummary } from "@/lib/usage-metering";
import UsagePanel from "./UsagePanel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("teach.usage.title");
}

// /teach/usage — what the teacher is consuming against what their plan allows
// (D-272 P1.3). Selling metered allowances without showing the meter is how you
// get an argument on the day someone is blocked, so this ships with the limits.
// Rendered server-side from the owner's own summary; the API exists for refresh.
export default async function TeachUsagePage() {
  const user = await getCurrentUser();
  if (!user || user.role === "student") notFound();
  return <UsagePanel initial={await getUsageSummary(user.id)} />;
}
