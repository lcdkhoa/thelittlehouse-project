import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import CoursesTable from "./CoursesTable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.courses.title");
}

// Admin course management: every non-draft course (public + private), regardless
// of owner. Drafts are intentionally excluded (see the requirement).
export default async function AdminCoursesPage() {
  const t = await getT();
  const courses = await prisma.course.findMany({
    where: { visibility: { in: ["PUBLIC", "PRIVATE"] } },
    orderBy: [{ updatedAt: "desc" }],
    select: {
      id: true,
      slug: true,
      title: true,
      visibility: true,
      owner: { select: { email: true } },
    },
  });

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("admin.courses.title")} subtitle={t("admin.courses.subtitle")} />
      <CoursesTable
        courses={courses.map((c) => ({
          id: c.id,
          slug: c.slug,
          title: c.title,
          visibility: c.visibility,
          ownerEmail: c.owner?.email ?? null,
        }))}
      />
    </PageContainer>
  );
}
