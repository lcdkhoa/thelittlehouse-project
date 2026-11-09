import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AuthGuard from "@/components/AuthGuard";
import { getLocale, getT } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { getBrowseCollection } from "@/lib/browse-collection";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";
import BrowseCollectionClient from "../../components/BrowseCollectionClient";
import type { ClientCourse } from "../../components/CourseCard";

/**
 * Trang một MÔN học. Mega-menu "Khám phá" trỏ vào đây.
 *
 * `force-dynamic` là bắt buộc: danh sách khoá học đi qua `courseListWhere` nên
 * khác nhau theo người xem (giáo viên chủ khoá thấy cả bản nháp của mình). Chỉ
 * taxonomy mới là thứ cache được, không phải trang này.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;

function findCategory(slug: string) {
  return prisma.category.findUnique({
    where: { slug },
    select: { slug: true, name: true, groupName: true, icon: true },
  });
}

/**
 * `Category.name`/`groupName` là cột `Json` nên Prisma khai kiểu `JsonValue`
 * (gồm cả `null`). Seed đảm bảo dạng `{ en, vi }`; ép kiểu ở đây là đúng cùng
 * cách `nav-categories.ts` đang làm, không phải chỗ này bịa ra.
 */
const asLocalized = (v: unknown) => v as LocalizedString | string;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const category = await findCategory(slug);
  if (!category) return pageTitleFromLabel("", "courses.index.title");
  return pageTitleFromLabel(
    resolveLocale(asLocalized(category.name), await getLocale()),
    "courses.index.title",
  );
}

export default async function CategoryBrowsePage({ params }: { params: Params }) {
  const { slug } = await params;
  const category = await findCategory(slug);
  // Môn KHÔNG tồn tại ⇒ 404. Môn tồn tại nhưng RỖNG ⇒ trang vẫn dựng với empty
  // state gọi đúng tên — đó là lý do mega-menu được phép hiện môn chưa có khoá.
  if (!category) notFound();

  const [user, locale, t] = await Promise.all([getCurrentUser(), getLocale(), getT()]);
  const { courses, completedLessonIds, favoritedCourseIds } = await getBrowseCollection(user, {
    category: { slug },
  });

  return (
    <AuthGuard allowAnonymous>
      <BrowseCollectionClient
        eyebrow={resolveLocale(asLocalized(category.groupName), locale)}
        title={resolveLocale(asLocalized(category.name), locale)}
        emptyDescription={t("courses.browse.emptyCategory")}
        iconSlug={category.slug}
        iconKey={category.icon}
        courses={courses as ClientCourse[]}
        completedLessonIds={completedLessonIds}
        favoritedCourseIds={favoritedCourseIds}
        isSignedIn={!!user}
      />
    </AuthGuard>
  );
}
