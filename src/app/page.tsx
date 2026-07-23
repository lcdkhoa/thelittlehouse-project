import { redirect } from "next/navigation";
import { getRequestBrand } from "@/brands/server";
import Landing from "@/components/Landing";
import HocVuiLanding from "@/components/Landing/HocVuiLanding";
import type { LandingFeaturedCourse, LandingPlan } from "@/components/Landing/MarketingSections";
import { DEFAULT_ROUTE } from "@/configs/constants";
import { getCurrentUser } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import type { LocalizedString } from "@/utils/resolve-locale";

// Signed-in visitors go straight to the course list; everyone else gets the
// marketing landing (mascot hero + features/courses/pricing sections).
// Reading the session opts this route into dynamic rendering.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function Home$inner() {
  const user = await getCurrentUser();
  if (user) redirect(DEFAULT_ROUTE);

  // Per-brand landing (D-154): the white-label brand ships its own hero with
  // the sign-in form embedded; it has no marketing/pricing sections, so skip
  // the marketing queries entirely.
  const brand = await getRequestBrand();
  if (brand.id === "hoc-vui") return <HocVuiLanding />;

  // Marketing data: the most-enrolled public courses + purchasable plans
  // (monthly price). Best-effort — the landing renders fine with empty lists.
  let featured: LandingFeaturedCourse[] = [];
  let plans: LandingPlan[] = [];
  try {
    const [featuredRaw, plansRaw] = await Promise.all([
      getTenantDb().course.findMany({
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
      getTenantDb().plan.findMany({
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

export default async function Home(...args: Parameters<typeof Home$inner>) {
  return runRequestTenant(() => Home$inner(...args));
}
