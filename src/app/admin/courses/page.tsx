import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import ModernPanel from "@/components/ModernPanel";
import CoursesToolbar from "./CoursesToolbar";
import CoursesTable from "./CoursesTable";
import { BASE_VISIBILITIES, buildCoursesWhere } from "./build-where";
import { parsePageSize } from "@/components/ModernTable/constants";
import type { LocalizedString } from "@/utils/resolve-locale";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.courses.title");
}

type SearchParams = Promise<{
  q?: string;
  visibility?: string;
  level?: string;
  category?: string;
  owner?: string;
  page?: string;
  pageSize?: string;
}>;

/**
 * Admin course management: every non-draft course (public + private), regardless
 * of owner. Drafts are intentionally excluded (D-42). Filter params narrow within
 * that base scope — they never expand it to include DRAFT.
 */
export default async function AdminCoursesPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getT();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const visibility = sp.visibility ?? "";
  const level = sp.level ?? "";
  const category = sp.category ?? "";
  const owner = sp.owner ?? "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const pageSize = parsePageSize(sp.pageSize);

  const where = buildCoursesWhere({ q, visibility, level, category, owner });

  const [courses, total, categories, owners] = await Promise.all([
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
    prisma.category.findMany({
      select: { id: true, name: true },
      orderBy: { sortOrder: "asc" },
    }),
    // Chỉ những người THỰC SỰ sở hữu khoá trong phạm vi trang (không nháp, D-42).
    // Lấy hết teacher/admin thì (a) danh sách không có trần khi số giáo viên tăng,
    // và (b) popup hiện cả người không có khoá nào — chọn vào là bảng trắng mà
    // admin không hiểu vì sao. Cùng nguyên tắc với facet media/bank: chỉ đưa ra
    // giá trị có dữ liệu thật đằng sau.
    prisma.user.findMany({
      where: { courses: { some: { visibility: { in: [...BASE_VISIBILITIES] } } } },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("admin.courses.title")} subtitle={t("admin.courses.subtitle")} />
      <ModernPanel
        title={t("admin.courses.listTitle")}
        count={total}
        toolbar={
          <CoursesToolbar
            initialQuery={q}
            initialVisibility={visibility}
            initialLevel={level}
            initialCategory={category}
            initialOwner={owner}
            initialPageSize={sp.pageSize ?? ""}
            categories={categories.map((c) => ({
              id: c.id,
              // Category.name is Json (LocalizedString) — resolve on the client
              // so switching locale updates chip labels without a server round-trip.
              name: c.name as LocalizedString | string,
            }))}
            owners={owners}
          />
        }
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
          visibility={visibility}
          level={level}
          category={category}
          owner={owner}
        />
      </ModernPanel>
    </PageContainer>
  );
}
