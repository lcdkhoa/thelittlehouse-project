import "server-only";

import type { LandingFeaturedCourse, LandingPlan } from "@/components/Landing/MarketingSections";
import { FEATURES } from "@/configs/features";
import {
  getLandingStats,
  LANDING_STATS_FALLBACK,
  planSeatCap,
  type LandingStats,
} from "@/lib/landing-stats";
import { prisma } from "@/lib/prisma";
import type { LocalizedString } from "@/utils/resolve-locale";

export interface LandingData {
  featured: LandingFeaturedCourse[];
  plans: LandingPlan[];
  stats: LandingStats;
}

/**
 * Lấy dữ liệu công khai cho trang landing (D-444).
 * Tách nguyên từ `src/app/page.tsx`, bỏ truy vấn heroRail, featured `take: 3`.
 */
export async function getLandingData(): Promise<LandingData> {
  try {
    // Bốn thứ độc lập ⇒ SONG SONG, không xâu chuỗi `await` (bài học D-355:
    // tuần tự thì tổng = tổng độ trễ, song song thì tổng = cái chậm nhất).
    const [featuredRaw, plansRaw, statsRaw] = await Promise.all([
      prisma.course.findMany({
        where: { visibility: "PUBLIC" },
        orderBy: { enrollments: { _count: "desc" } },
        take: 3,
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
          badge: true,
          prices: {
            where: { interval: "MONTH", isActive: true },
            select: { amount: true },
          },
          // Số ghế của gói — dải tiền của landing nói "trả theo số ghế", nên con
          // số đó phải là con số THẬT của gói chứ không phải chữ viết cứng
          // (D-387). Đọc qua khoá registry, không gõ chuỗi tay (CLAUDE.md).
          features: {
            where: { feature: { key: FEATURES.MAX_ACTIVE_STUDENTS } },
            select: { value: true, enabled: true },
          },
        },
      }),
      getLandingStats(),
    ]);

    const featured: LandingFeaturedCourse[] = featuredRaw.map((c) => ({
      slug: c.slug,
      title: c.title,
      excerpt: c.excerpt,
      coverImage: c.coverImage,
      categoryName: (c.category?.name ?? null) as LocalizedString | null,
      enrollCount: c._count.enrollments,
    }));

    const plans: LandingPlan[] = plansRaw.map((p) => ({
      key: p.key,
      name: p.name,
      badge: p.badge,
      monthlyAmount: p.prices[0]?.amount ?? null,
      seatCap: planSeatCap(p.features[0]),
    }));

    return {
      featured,
      plans,
      stats: statsRaw,
    };
  } catch {
    /* best-effort — an empty landing beats a crashed one */
    return {
      featured: [],
      plans: [],
      stats: LANDING_STATS_FALLBACK,
    };
  }
}
