import { redirect } from "next/navigation";
import { getRequestBrand } from "@/brands/server";
import Landing from "@/components/Landing";
import type { HeroRailData } from "@/components/Landing/HeroChapterRail";
import HocVuiLanding from "@/components/Landing/HocVuiLanding";
import type { LandingFeaturedCourse, LandingPlan } from "@/components/Landing/MarketingSections";
import { DEFAULT_ROUTE } from "@/configs/constants";
import { getCurrentUser } from "@/lib/auth";
import { getLandingStats, LANDING_STATS_FALLBACK } from "@/lib/landing-stats";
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

  // Per-brand landing (D-154): the white-label brand ships its own hero with
  // the sign-in form embedded; it has no marketing/pricing sections, so skip
  // the marketing queries entirely.
  const brand = await getRequestBrand();
  if (brand.id === "hoc-vui") return <HocVuiLanding />;

  // Marketing data: the most-enrolled public courses + purchasable plans
  // (monthly price). Best-effort — the landing renders fine with empty lists.
  let featured: LandingFeaturedCourse[] = [];
  let plans: LandingPlan[] = [];
  let stats = LANDING_STATS_FALLBACK;
  let heroRail: HeroRailData | null = null;
  try {
    // Bốn thứ độc lập ⇒ SONG SONG, không xâu chuỗi `await` (bài học D-355:
    // tuần tự thì tổng = tổng độ trễ, song song thì tổng = cái chậm nhất).
    const [featuredRaw, plansRaw, statsRaw, railCourse] = await Promise.all([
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
      getLandingStats(),
      // Rãnh chương của hero: khoá công khai nhiều lượt ghi danh nhất, chương
      // đầu tiên CÓ BÀI của nó, tối đa 4 bài. Dữ liệu THẬT — hero không dựng
      // khoá giả.
      //
      // Lấy 10 chương đầu thay vì lọc `lessons: some` ở tầng DB để **số thứ tự
      // chương hiển thị là số thật**: lọc trước rồi `take: 1` sẽ luôn ra "Chương
      // 1" kể cả khi chương có bài thực ra là chương 3. Giới hạn 10 để không kéo
      // cả khoá 50 chương về chỉ để đếm.
      prisma.course.findFirst({
        where: { visibility: "PUBLIC", modules: { some: { lessons: { some: {} } } } },
        orderBy: { enrollments: { _count: "desc" } },
        select: {
          slug: true,
          title: true,
          modules: {
            orderBy: { sortOrder: "asc" },
            take: 10,
            select: {
              title: true,
              _count: { select: { lessons: true } },
              lessons: {
                orderBy: { sortOrder: "asc" },
                take: 4,
                select: { id: true, title: true, type: true, estimatedMinutes: true },
              },
            },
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
    stats = statsRaw;

    const railIndex = railCourse?.modules.findIndex((m) => m.lessons.length > 0) ?? -1;
    const railModule = railIndex >= 0 ? railCourse?.modules[railIndex] : undefined;
    if (railCourse && railModule) {
      heroRail = {
        courseSlug: railCourse.slug,
        courseTitle: railCourse.title,
        moduleTitle: railModule.title,
        // Vị trí thật trong danh sách chương đã sắp theo `sortOrder`, đếm từ 1.
        moduleIndex: railIndex + 1,
        lessonCount: railModule._count.lessons,
        lessons: railModule.lessons.map((l) => ({
          id: l.id,
          title: l.title,
          type: l.type,
          durationMinutes: l.estimatedMinutes ?? null,
        })),
      };
    }
  } catch {
    /* best-effort — an empty landing beats a crashed one */
  }

  return <Landing featured={featured} plans={plans} stats={stats} heroRail={heroRail} />;
}
