import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AuthGuard from "@/components/AuthGuard";
import { getT } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { getBrowseCollection } from "@/lib/browse-collection";
import { slugToLevel } from "@/lib/browse-routes";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import BrowseCollectionClient from "../../components/BrowseCollectionClient";
import type { ClientCourse } from "../../components/CourseCard";

/**
 * Trang một CẤP HỌC — trục duyệt thứ hai, cắt ngang mọi môn ("con tôi học tiểu
 * học" là câu hỏi không đi qua môn nào cả). Song song với trang môn và dùng
 * chung shell + helper server với nó.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = Promise<{ level: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { level: raw } = await params;
  const level = slugToLevel(raw);
  if (!level) return pageTitleFromLabel("", "courses.index.title");
  const t = await getT();
  return pageTitleFromLabel(t(`courses.index.levels.${level}`), "courses.index.title");
}

export default async function LevelBrowsePage({ params }: { params: Params }) {
  const { level: raw } = await params;
  const level = slugToLevel(raw);
  // Cấp học là enum ĐÓNG: slug lạ không có trang. Khác hẳn môn rỗng — môn rỗng
  // vẫn tồn tại trong taxonomy nên vẫn có trang.
  if (!level) notFound();

  const [user, t] = await Promise.all([getCurrentUser(), getT()]);
  const { courses, completedLessonIds, favoritedCourseIds } = await getBrowseCollection(user, {
    level,
  });

  return (
    <AuthGuard allowAnonymous>
      <BrowseCollectionClient
        eyebrow={t("header.byLevel")}
        title={t(`courses.index.levels.${level}`)}
        emptyDescription={t("courses.browse.emptyLevel")}
        courses={courses as ClientCourse[]}
        completedLessonIds={completedLessonIds}
        favoritedCourseIds={favoritedCourseIds}
        isSignedIn={!!user}
      />
    </AuthGuard>
  );
}
