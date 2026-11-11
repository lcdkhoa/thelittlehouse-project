import { beforeEach, describe, expect, it, vi } from "vitest";
import { getLandingData } from "./landing-data";
import { prisma } from "@/lib/prisma";
import { getLandingStats, LANDING_STATS_FALLBACK } from "@/lib/landing-stats";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    course: {
      findMany: vi.fn(),
    },
    plan: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/landing-stats", () => ({
  getLandingStats: vi.fn(),
  LANDING_STATS_FALLBACK: { subjectCount: 20, levelCount: 6, freeStudentCap: 15 },
  planSeatCap: vi.fn((feature) => (feature?.value ? Number(feature.value) : null)),
}));

describe("getLandingData (D-444)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns mapped featured courses (take 3), plans, and stats when prisma succeeds", async () => {
    const mockCourses = [
      {
        slug: "course-1",
        title: "Course 1",
        excerpt: "Excerpt 1",
        coverImage: "/c1.png",
        category: { name: { vi: "Toán", en: "Math" } },
        _count: { enrollments: 42 },
      },
      {
        slug: "course-2",
        title: "Course 2",
        excerpt: null,
        coverImage: null,
        category: null,
        _count: { enrollments: 12 },
      },
    ];

    const mockPlans = [
      {
        key: "free",
        name: "Miễn phí",
        badge: null,
        prices: [{ amount: 0 }],
        features: [{ value: "15", enabled: true }],
      },
      {
        key: "premium",
        name: "Nâng cao",
        badge: "Phổ biến",
        prices: [{ amount: 109000 }],
        features: [{ value: "200", enabled: true }],
      },
    ];

    const mockStats = { subjectCount: 25, levelCount: 6, freeStudentCap: 15 };

    vi.mocked(prisma.course.findMany).mockResolvedValueOnce(mockCourses as never);
    vi.mocked(prisma.plan.findMany).mockResolvedValueOnce(mockPlans as never);
    vi.mocked(getLandingStats).mockResolvedValueOnce(mockStats);

    const data = await getLandingData();

    expect(prisma.course.findMany).toHaveBeenCalledWith({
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
    });

    expect(data.featured).toEqual([
      {
        slug: "course-1",
        title: "Course 1",
        excerpt: "Excerpt 1",
        coverImage: "/c1.png",
        categoryName: { vi: "Toán", en: "Math" },
        enrollCount: 42,
      },
      {
        slug: "course-2",
        title: "Course 2",
        excerpt: null,
        coverImage: null,
        categoryName: null,
        enrollCount: 12,
      },
    ]);

    expect(data.plans).toEqual([
      {
        key: "free",
        name: "Miễn phí",
        badge: null,
        monthlyAmount: 0,
        seatCap: 15,
      },
      {
        key: "premium",
        name: "Nâng cao",
        badge: "Phổ biến",
        monthlyAmount: 109000,
        seatCap: 200,
      },
    ]);

    expect(data.stats).toEqual(mockStats);
  });

  it("catches DB error and returns empty lists with LANDING_STATS_FALLBACK", async () => {
    vi.mocked(prisma.course.findMany).mockRejectedValueOnce(new Error("Connection failed"));

    const data = await getLandingData();

    expect(data.featured).toEqual([]);
    expect(data.plans).toEqual([]);
    expect(data.stats).toEqual(LANDING_STATS_FALLBACK);
  });
});
