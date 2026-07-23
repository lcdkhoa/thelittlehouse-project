import type { Metadata } from "next";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import AuthGuard from "@/components/AuthGuard";
import { getCurrentUser } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
import { courseListWhere } from "@/utils/get-course";
import { computeCourseProgress } from "@/utils/course-progress";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { Prisma } from "@prisma/client";
import CoursesIndexClient from "./components/CoursesIndexClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ q?: string; category?: string; level?: string; fav?: string }>;

async function generateMetadata$inner(): Promise<Metadata> {
  return pageTitleFromKey("courses.index.title");
}

async function CoursesIndexPage$inner({ searchParams }: { searchParams: SearchParams }) {
  const user = await getCurrentUser();
  const dbUser = user
    ? await getTenantDb().user.findUnique({
        where: { id: user.id },
        select: { name: true },
      })
    : null;

  const sp = await searchParams;
  const query = sp.q || "";
  const categoryFilter = sp.category || "";
  const levelFilter = sp.level || "";
  // Favorites filter (?fav=1) — signed-in only; anonymous visitors have none.
  const favFilter = !!user && sp.fav === "1";

  const baseWhere = courseListWhere(user);
  const andConditions: Prisma.CourseWhereInput[] = [baseWhere];

  if (favFilter && user) {
    andConditions.push({ favorites: { some: { userId: user.id } } });
  }

  if (query) {
    andConditions.push({
      OR: [
        { title: { contains: query, mode: "insensitive" } },
        { excerpt: { contains: query, mode: "insensitive" } },
        { description: { contains: query, mode: "insensitive" } },
      ],
    });
  }

  if (categoryFilter && categoryFilter !== "all") {
    // The chip carries a category slug; filter via the relation.
    andConditions.push({ category: { slug: categoryFilter } });
  }

  if (levelFilter && levelFilter !== "all") {
    andConditions.push({ level: levelFilter as Prisma.EnumCourseLevelFilter["equals"] });
  }

  const whereClause: Prisma.CourseWhereInput = {
    AND: andConditions,
  };

  // 1. Build filter facets from the courses a viewer may see.
  //    Categories: only those actually in use, returned grouped (group → sortOrder)
  //    so the client can render group-labelled chip rows. Levels: distinct in use.
  const usedFacets = await getTenantDb().course.findMany({
    where: baseWhere,
    select: { categoryId: true, level: true },
  });
  const usedCategoryIds = [
    ...new Set(usedFacets.map((c) => c.categoryId).filter((id): id is string => !!id)),
  ];
  const categories = await getTenantDb().category.findMany({
    where: { id: { in: usedCategoryIds } },
    select: { slug: true, name: true, group: true, groupName: true },
    orderBy: [{ group: "asc" }, { sortOrder: "asc" }],
  });
  const levels = [...new Set(usedFacets.map((c) => c.level))];

  // 2. Fetch completed lesson IDs for this user
  const progressRows = user
    ? await getTenantDb().lessonProgress.findMany({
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
  const courses = await getTenantDb().course.findMany({
    where: whereClause,
    select: {
      id: true,
      slug: true,
      title: true,
      excerpt: true,
      coverImage: true,
      coverPosition: true,
      category: { select: { slug: true, name: true } },
      level: true,
      tags: true,
      accentKey: true,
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
              optional: true,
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
              lastLessonId: true,
            },
          }
        : false,
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  // 4. Fetch the user's most recent enrollments and pick the most recent one that
  //    is not yet 100% complete (for the Resume Hero section). Completion is now
  //    derived from lesson progress, not certificate presence.
  const recentEnrollments = user
    ? await getTenantDb().enrollment.findMany({
        // Scope to courses the learner may still see: a course drafted (or made
        // private/uninvited) after enrollment must NOT surface in the resume hero
        // — otherwise the card links to /learn which 404s (mirrors courseListWhere,
        // the same filter the card grid uses).
        where: { userId: user.id, course: courseListWhere(user) },
        orderBy: { updatedAt: "desc" },
        take: 8,
        include: {
          course: {
            select: {
              id: true,
              title: true,
              slug: true,
              coverImage: true,
              coverPosition: true,
              category: { select: { slug: true, name: true } },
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
                      optional: true,
                    },
                  },
                },
              },
            },
          },
        },
      })
    : [];
  const activeEnrollment =
    recentEnrollments.find(
      (e) => computeCourseProgress(e.course.modules, completedLessonIdsSet).percent < 100,
    ) ?? null;

  // Calculate active enrollment progress if exists
  const activeProgress = activeEnrollment
    ? computeCourseProgress(activeEnrollment.course.modules, completedLessonIdsSet)
    : null;

  // The user's bookmarked course ids (drives the card hearts + fav chip badge).
  const favoritedCourseIds = user
    ? (
        await getTenantDb().courseFavorite.findMany({
          where: { userId: user.id },
          select: { courseId: true },
        })
      ).map((f) => f.courseId)
    : [];

  // Serialize date objects safely (and widen Prisma's Json `name`/`groupName` to
  // the client's LocalizedString shape — the seed guarantees the { en, vi } form).
  const serializedCourses = JSON.parse(JSON.stringify(courses));
  const serializedCategories = JSON.parse(JSON.stringify(categories));
  const serializedActiveEnrollment = activeEnrollment
    ? JSON.parse(JSON.stringify(activeEnrollment))
    : null;

  // The listing stays login-only; the segment layout no longer guards because
  // /courses/[slug] (overview) is public — D-147.
  return (
    <AuthGuard>
      <CoursesIndexClient
        dbUserName={dbUser?.name ?? null}
        query={query}
        categoryFilter={categoryFilter}
        levelFilter={levelFilter}
        favFilter={favFilter}
        isSignedIn={!!user}
        categories={serializedCategories}
        levels={levels}
        courses={serializedCourses}
        activeEnrollment={serializedActiveEnrollment}
        activeProgress={activeProgress}
        completedLessonIds={completedLessonIds}
        favoritedCourseIds={favoritedCourseIds}
      />
    </AuthGuard>
  );
}

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function CoursesIndexPage(...args: Parameters<typeof CoursesIndexPage$inner>) {
  return runRequestTenant(() => CoursesIndexPage$inner(...args));
}
