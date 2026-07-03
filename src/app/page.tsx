import { redirect } from "next/navigation";
import Landing from "@/components/Landing";
import type { LandingFeaturedCourse, LandingPlan } from "@/components/Landing/MarketingSections";
import { DEFAULT_ROUTE } from "@/configs/constants";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { LocalizedString } from "@/utils/resolve-locale";

// Signed-in visitors go straight to the course list; everyone else gets the
// marketing landing (mascot hero + features/courses/pricing sections).
// Reading the session opts this route into dynamic rendering.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect(DEFAULT_ROUTE);

  // Marketing data: the most-enrolled public courses + purchasable plans
  // (monthly price). Best-effort — the landing renders fine with empty lists.
  let featured: LandingFeaturedCourse[] = [];
  let plans: LandingPlan[] = [];
  try {
    const [featuredRaw, plansRaw] = await Promise.all([
      prisma.course.findMany({
        where: { visibility: "PUBLIC" },
        orderBy: { enrollments: { _count: "desc" } },
        take: 4,
        select: {
          slug: true,
          title: true,
          excerpt: true,
          coverImage: true,
          category: { select: { name: true } },
          _count: { select: { enrollments: true } },
        },
      }),
      prisma.plan.findMany({
        where: { isActive: true },
        orderBy: { rank: "asc" },
        select: {
          key: true,
          name: true,
          prices: {
            where: { interval: "MONTH", isActive: true },
            select: { amount: true },
          },
        },
      }),
    ]);
    featured = featuredRaw.map((c) => ({
      slug: c.slug,
      title: c.title,
      excerpt: c.excerpt,
      coverImage: c.coverImage,
      categoryName: (c.category?.name ?? null) as LocalizedString | null,
      enrollCount: c._count.enrollments,
    }));
    plans = plansRaw.map((p) => ({
      key: p.key,
      name: p.name,
      monthlyAmount: p.prices[0]?.amount ?? null,
    }));
  } catch {
    /* best-effort — an empty landing beats a crashed one */
  }

  return <Landing featured={featured} plans={plans} />;
}
