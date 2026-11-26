import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getRequestBrand } from "@/brands/server";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getSubscriptionStatus } from "@/lib/subscription";
import { getTeacherToday } from "@/lib/teacher-today";
import TeacherToday from "./components/today/TeacherToday";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("teach.nav.today");
}

export const LEGACY_FILTER_KEYS = ["q", "visibility", "level", "category", "page"] as const;

export default async function TeachPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    visibility?: string;
    level?: string;
    category?: string;
    page?: string;
  }>;
}) {
  const sp = await searchParams;
  const hasLegacyKey = LEGACY_FILTER_KEYS.some((key) => key in sp && sp[key] !== undefined);
  if (hasLegacyKey) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (v !== undefined) {
        if (Array.isArray(v)) {
          for (const item of v) {
            params.append(k, item);
          }
        } else {
          params.append(k, v);
        }
      }
    }
    const qs = params.toString();
    redirect(qs ? `/teach/courses?${qs}` : "/teach/courses");
  }

  const user = await getCurrentUser();
  if (!user) return null;

  const now = new Date();
  const brand = await getRequestBrand();
  const showSubscription = brand.flags.billing && user.role !== "admin";
  const [data, subscription] = await Promise.all([
    getTeacherToday(user, now),
    showSubscription ? getSubscriptionStatus(user.id, now) : Promise.resolve(null),
  ]);

  return <TeacherToday data={data} now={now} subscription={subscription} />;
}
