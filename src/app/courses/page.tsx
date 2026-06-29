import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { courseListWhere } from "@/utils/get-course";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { Prisma } from "@prisma/client";
import CoursesIndexClient from "./components/CoursesIndexClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ q?: string; category?: string }>;

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("courses.index.title");
}

export default async function CoursesIndexPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await getCurrentUser();
  const dbUser = user
    ? await prisma.user.findUnique({
        where: { id: user.id },
        select: { name: true },
      })
    : null;

  const sp = await searchParams;
  const query = sp.q || "";
  const categoryFilter = sp.category || "";

  const baseWhere = courseListWhere(user);
  const andConditions: Prisma.CourseWhereInput[] = [baseWhere];

  if (query) {
    andConditions.push({
      OR: [
        { title: { contains: query, mode: "insensitive" } },
        { excerpt: { contains: query, mode: "insensitive" } },
        { description: { contains: query, mode: "insensitive" } },
        { category: { contains: query, mode: "insensitive" } },
      ],
    });
  }

  if (categoryFilter && categoryFilter !== "all") {
    andConditions.push({
      category: categoryFilter,
    });
  }

  const whereClause: Prisma.CourseWhereInput = {
    AND: andConditions,
  };

  // 1. Fetch unique categories for filter chips
  const distinctCategories = await prisma.course.findMany({
    where: baseWhere,
    select: { category: true },
    distinct: ["category"],
  });
  const categories = distinctCategories.map((c) => c.category).filter((c): c is string => !!c);

  // 2. Fetch completed lesson IDs for this user
  const progressRows = user
    ? await prisma.lessonProgress.findMany({
        where: {
          userId: user.id,
          status: "COMPLETED",
        },
        select: {
          lessonId: true,
        },
      })
    : [];
  const completedLessonIds = progressRows.map((r) => r.lessonId);
  const completedLessonIdsSet = new Set(completedLessonIds);

  // 3. Fetch courses
  const courses = await prisma.course.findMany({
    where: whereClause,
    select: {
      id: true,
      slug: true,
      title: true,
      excerpt: true,
      coverImage: true,
      coverPosition: true,
      category: true,
      tags: true,
      visibility: true,
      sortOrder: true,
      createdAt: true,
      updatedAt: true,
      owner: {
        select: {
          name: true,
          image: true,
        },
      },
      modules: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          lessons: {
            orderBy: { sortOrder: "asc" },
            select: {
              id: true,
              estimatedMinutes: true,
            },
          },
        },
      },
      enrollments: user
        ? {
            where: { userId: user.id },
            select: {
              id: true,
              enrolledAt: true,
              certUrl: true,
              lastLessonId: true,
            },
          }
        : false,
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  // 4. Fetch user's most recently active in-progress course (for Resume Hero section)
  const activeEnrollment = user
    ? await prisma.enrollment.findFirst({
        where: {
          userId: user.id,
          certUrl: null, // in progress (no certificate yet)
        },
        orderBy: {
          updatedAt: "desc",
        },
        include: {
          course: {
            select: {
              id: true,
              title: true,
              slug: true,
              coverImage: true,
              coverPosition: true,
              category: true,
              excerpt: true,
              modules: {
                orderBy: { sortOrder: "asc" },
                select: {
                  id: true,
                  lessons: {
                    orderBy: { sortOrder: "asc" },
                    select: {
                      id: true,
                      estimatedMinutes: true,
                    },
                  },
                },
              },
            },
          },
        },
      })
    : null;

  // Helpers to calculate progress on server
  const getCourseProgress = (courseModules: { lessons: { id: string }[] }[]) => {
    const lessons = courseModules.flatMap((m) => m.lessons);
    const total = lessons.length;
    if (total === 0) return { total: 0, completed: 0, percent: 0 };
    const completed = lessons.filter((l) => completedLessonIdsSet.has(l.id)).length;
    const percent = Math.round((completed / total) * 100);
    return { total, completed, percent };
  };

  // Calculate active enrollment progress if exists
  const activeProgress = activeEnrollment
    ? getCourseProgress(activeEnrollment.course.modules)
    : null;

  // Serialize date objects safely
  const serializedCourses = JSON.parse(JSON.stringify(courses));
  const serializedActiveEnrollment = activeEnrollment
    ? JSON.parse(JSON.stringify(activeEnrollment))
    : null;

  return (
    <CoursesIndexClient
      dbUserName={dbUser?.name ?? null}
      query={query}
      categoryFilter={categoryFilter}
      categories={categories}
      courses={serializedCourses}
      activeEnrollment={serializedActiveEnrollment}
      activeProgress={activeProgress}
      completedLessonIds={completedLessonIds}
    />
  );
}
