import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SkinThemeProvider from "@/themes/SkinThemeProvider";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { normalizeCourseBackground } from "@/lib/course-settings";
import { prisma } from "@/lib/prisma";
import { resolveShareGuest } from "@/lib/share-access";
import { findTrashedImageUrls } from "@/lib/trashed-media";
import { TrashedMediaProvider } from "@/components/content/TrashedMediaContext";
import { lessonTypeHasBody } from "@/lib/validation";
import {
  getCoursePlayerData,
  type PlayerLesson,
  type PlayerModule,
} from "@/utils/get-course-player";
import { readLessonContent } from "@/utils/lesson-content";
import GuestAwareProgressBar from "../../components/GuestAwareProgressBar";
import GuestAwareRail from "../../components/GuestAwareRail";
import LessonPane from "../../components/LessonPane";
import CourseNotes from "../../components/notes/CourseNotes";
import { resolvePlayerChrome } from "../../components/player-chrome";
import PlayerShell from "../../components/PlayerShell";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    lesson?: string | string[];
    preview?: string | string[];
    simulate?: string | string[];
    view?: string | string[];
    share?: string | string[];
  }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = await prisma.course.findUnique({
    where: { slug },
    select: { title: true },
  });
  if (!course) return {};
  return pageTitleFromLabel(course.title);
}

export default async function CoursePlayerPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const sp = await searchParams;
  const requestedLessonId = typeof sp.lesson === "string" ? sp.lesson : undefined;
  const shareToken = typeof sp.share === "string" ? sp.share : undefined;

  const user = await getCurrentUser();
  // Logged-in users ignore the share token and learn normally (persisted).
  const guest = !user && shareToken ? await resolveShareGuest(slug, shareToken) : null;
  // Mô phỏng học sinh chặt (D-349). Truyền thẳng vào loader vì nó quyết định cổng
  // gating; với người KHÔNG phải nhân sự, loader trả isOwnerOrAdmin=false nên cờ
  // này vô nghĩa — họ vốn đã chịu mọi hạn chế. `preview` bên dưới chốt lại lần nữa.
  const wantsSimulate = sp.preview === "1" && sp.simulate === "1";
  const data = await getCoursePlayerData(slug, user, { guest, simulate: wantsSimulate });
  if (!data) notFound();

  const isGuest = !user && !!guest;

  // Preview mode: a teacher/admin viewing their own course via the "Xem trước"
  // button. Learning activity is not persisted. Honored only for owner/admin so
  // students can't append ?preview=1 to dodge their own progress tracking.
  const preview = sp.preview === "1" && data.isOwnerOrAdmin;
  // Chỉ có nghĩa khi preview có nghĩa: học sinh gắn thêm cờ này không đổi được gì.
  const simulate = preview && sp.simulate === "1";
  // Course-wide "My notes" pane (D-145): shown to authenticated, non-preview
  // learners in place of the lesson pane; the rail keeps the course structure.
  const showNotes = sp.view === "notes" && Boolean(user) && !preview;

  // Flatten lessons in display order to drive selection + prev/next nav.
  const flat: { lesson: PlayerLesson; module: PlayerModule }[] = [];
  data.modules.forEach((m) => m.lessons.forEach((lesson) => flat.push({ lesson, module: m })));

  let index = -1;
  if (requestedLessonId) index = flat.findIndex((f) => f.lesson.id === requestedLessonId);
  const isCourse100Percent =
    data.progress.total > 0 && data.progress.completed >= data.progress.total;
  if (index < 0 && data.resumeLessonId && !isCourse100Percent)
    index = flat.findIndex((f) => f.lesson.id === data.resumeLessonId);
  if (index < 0 && flat.length > 0) index = 0;

  const current = index >= 0 ? flat[index] : null;
  // Keep preview mode sticky across in-player navigation — otherwise clicking a
  // lesson drops ?preview=1 and the visit gets tracked as real progress.
  const previewSuffix = preview ? `&preview=1${simulate ? "&simulate=1" : ""}` : "";
  // A guest keeps the share token in every in-player link so navigation stays
  // authorized (D-233), mirroring how preview keeps ?preview=1 sticky.
  const guestSuffix = isGuest && shareToken ? `&share=${shareToken}` : "";
  const navSuffix = `${previewSuffix}${guestSuffix}`;
  const prevHref =
    index > 0 ? `/courses/${slug}/learn?lesson=${flat[index - 1].lesson.id}${navSuffix}` : null;
  const nextHref =
    index >= 0 && index < flat.length - 1
      ? `/courses/${slug}/learn?lesson=${flat[index + 1].lesson.id}${navSuffix}`
      : null;

  // The lesson body is fetched only when accessible (gating enforced again
  // server-side). Every type in LESSON_TYPES_WITH_BODY stores its body the same
  // way a READING body is stored (R2 block JSON): ASSIGNMENT instructions,
  // DISCUSSION intro, VIDEO/AUDIO instructions — rendered above the submit form,
  // chat frame or player respectively.
  let content: unknown = null;
  if (current && lessonTypeHasBody(current.lesson.type) && !current.module.lock.locked) {
    content = await readLessonContent(data.course.id, current.lesson.id);
  }
  // Sidecar thùng rác (spec 2026-08-08 §5.4): ảnh có tệp đang trong thùng rác ẩn
  // ngay trên bề mặt player. Doc KHÔNG bị sửa — chỉ renderer đổi cách vẽ, và
  // `mode` chọn theo BỀ MẶT chứ không theo vai, nên `simulate=1` (D-349) vẫn
  // trung thực: chủ khoá đang mô phỏng thấy đúng ô trống mà học viên thấy.
  const trashedMedia = await findTrashedImageUrls(content);

  // Personal reading settings + owner-tier skin (see player-chrome.ts). The
  // content background is not here — it is a course column, read off `data`.
  const { skinId, initialSettings, resetDefaults } = await resolvePlayerChrome(
    data.course.id,
    data.course.ownerId,
    user,
  );

  return (
    <SkinThemeProvider skinId={skinId}>
      <PlayerShell
        courseId={data.course.id}
        accentKey={data.course.accentKey}
        shareTitle={data.course.title}
        sharePrivate={data.course.visibility !== "PUBLIC"}
        initialSettings={initialSettings}
        resetDefaults={resetDefaults}
        courseBg={normalizeCourseBackground(data.course)}
        isGuest={isGuest}
        simulate={simulate}
        progress={
          <GuestAwareProgressBar
            completed={data.progress.completed}
            total={data.progress.total}
            byType={data.progress.byType}
            courseId={data.course.id}
            preview={preview}
            hasCertificate={data.hasCertificate}
            lessonIndex={flat.map((f) => ({ id: f.lesson.id, type: f.lesson.type }))}
          />
        }
        rail={
          <GuestAwareRail
            modules={data.modules}
            currentLessonId={showNotes ? null : (current?.lesson.id ?? null)}
            courseSlug={slug}
            courseTitle={data.course.title}
            preview={preview}
            simulate={simulate}
            guestShareToken={isGuest ? shareToken : undefined}
            backHref={`/courses/${slug}`}
          />
        }
        pane={
          showNotes ? (
            <CourseNotes courseId={data.course.id} courseSlug={slug} />
          ) : (
            <TrashedMediaProvider urls={trashedMedia} mode="hide">
              <LessonPane
                key={current?.lesson?.id}
                courseId={data.course.id}
                lesson={current?.lesson ?? null}
                module={current?.module ?? null}
                content={content}
                enrolled={data.enrolled}
                isAuthenticated={Boolean(user)}
                isTeacher={user?.role === "teacher"}
                currentUserId={user?.id ?? null}
                canModerate={data.isOwnerOrAdmin}
                preview={preview}
                simulate={simulate}
                courseSlug={slug}
                isGuest={isGuest}
                shareToken={isGuest ? (shareToken ?? null) : null}
                prevHref={prevHref}
                nextHref={nextHref}
                progressCompleted={data.progress.completed}
                progressTotal={data.progress.total}
                courseAttachments={data.courseAttachments}
                hasCertificate={data.hasCertificate}
              />
            </TrashedMediaProvider>
          )
        }
      />
    </SkinThemeProvider>
  );
}
