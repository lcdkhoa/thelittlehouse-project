import type { Metadata } from "next";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import ModernPanel from "@/components/ModernPanel";
import CoursesToolbar from "./CoursesToolbar";
import CoursesTable from "./CoursesTable";
import { parsePageSize } from "@/components/ModernTable/constants";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.courses.title");
}

type SearchParams = Promise<{
  q?: string;
  page?: string;
  pageSize?: string;
}>;

// Admin course management: every non-draft course (public + private), regardless
// of owner. Drafts are intentionally excluded (see the requirement).
export default async function AdminCoursesPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getT();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const pageSize = parsePageSize(sp.pageSize);

  const where: Prisma.CourseWhereInput = {
    visibility: { in: ["PUBLIC", "PRIVATE"] },
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { slug: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [courses, total] = await Promise.all([
    prisma.course.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        slug: true,
        title: true,
        visibility: true,
        owner: { select: { email: true } },
      },
    }),
    prisma.course.count({ where }),
  ]);

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("admin.courses.title")} subtitle={t("admin.courses.subtitle")} />
      <ModernPanel
        title={t("admin.courses.listTitle")}
        count={total}
        toolbar={<CoursesToolbar initialQuery={q} />}
        bodyPadding={false}
      >
        <CoursesTable
          courses={courses.map((c) => ({
            id: c.id,
            slug: c.slug,
            title: c.title,
            visibility: c.visibility,
            ownerEmail: c.owner?.email ?? null,
          }))}
          page={page}
          total={total}
          pageSize={pageSize}
          q={q}
        />
      </ModernPanel>
    </PageContainer>
  );
}
