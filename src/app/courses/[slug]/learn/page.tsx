import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import SkinThemeProvider from "@/themes/SkinThemeProvider";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { normalizeCourseBackground } from "@/lib/course-settings";
import { prisma } from "@/lib/prisma";
import { canEnrollByRole, getCourseViewAccess } from "@/lib/course-access";
import { getTrialLesson } from "@/lib/course-trial";
import { resolveSharedCourse } from "@/lib/share-access";
import { findTrashedImageUrls } from "@/lib/trashed-media";
import { TrashedMediaProvider } from "@/components/content/TrashedMediaContext";
import { lessonTypeHasBody } from "@/lib/validation";
import {
  getCoursePlayerData,
  type PlayerLesson,
  type PlayerModule,
} from "@/utils/get-course-player";
import { readLessonContent } from "@/utils/lesson-content";
import { redactForTrial, trialEnrollHref } from "@/utils/trial-redact";
import GuestAwareProgressBar from "../../components/GuestAwareProgressBar";
import GuestAwareRail from "../../components/GuestAwareRail";
import LessonPane from "../../components/LessonPane";
import CourseNotes from "../../components/notes/CourseNotes";
import { resolvePlayerChrome } from "../../components/player-chrome";
import PlayerShell from "../../components/PlayerShell";
import ShareClaimGate from "../../components/ShareClaimGate";
import ShareLinkNotice from "../../components/ShareLinkNotice";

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
    trial?: string | string[];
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
  const isTrial =
    typeof sp.trial === "string"
      ? sp.trial === "1"
      : Array.isArray(sp.trial)
        ? sp.trial.at(-1) === "1"
        : false;

  const user = await getCurrentUser();

  // ── Link chia sẻ (D-233, sửa lớn 2026-08-16) ───────────────────────────────
  // Dòng này TỪNG là `!user && shareToken ? … : null`, tức có phiên là VỨT token.
  // Với khoá PRIVATE thì `canViewContent` đòi đã ghi danh, nên người vừa đăng
  // nhập theo link rơi thẳng vào 404 — đúng lỗi khách hàng báo.
  const shared = shareToken ? await resolveSharedCourse(slug, shareToken) : null;

  // ── Cửa vào học thử hoặc bảo vệ cổng khách (D-444) ─────────────────────────
  // Có phiên: bỏ qua trial. Có cả share lẫn trial: share thắng.
  let isTrialGuest = false;
  let trialInfo: { lessonId: string; enrollHref: string } | null = null;
  if (!user && !shared) {
    if (shareToken) {
      // Token chia sẻ có mặt nhưng hỏng ⇒ để rơi xuống ShareLinkNotice ở dưới
    } else if (!isTrial) {
      // Không có token chia sẻ và không có trial=1 ⇒ redirect về /login?next=... (phòng thủ khi proxy bị vượt)
      const headerPath = (await headers()).get("x-pathname");
      const currentUrl =
        headerPath ||
        `/courses/${slug}/learn${requestedLessonId ? `?lesson=${requestedLessonId}` : ""}`;
      redirect(`/login?next=${encodeURIComponent(currentUrl)}`);
    } else {
      // trial=1: kiểm tra bài học thử
      const trial = await getTrialLesson({ slug });
      if (!trial) {
        redirect(`/courses/${slug}`);
      }
      if (requestedLessonId !== trial.lessonId) {
        redirect(`/courses/${slug}/learn?lesson=${trial.lessonId}&trial=1`);
      }
      isTrialGuest = true;
      trialInfo = { lessonId: trial.lessonId, enrollHref: trialEnrollHref(slug) };
    }
  }

  // CỐ Ý không bỏ cuộc ngay khi token hỏng: một token đã xoay vòng nằm trong
  // bookmark cũ không được cướp quyền mà người dùng vốn có bằng đường khác (đã
  // ghi danh, chủ khoá, trợ giảng). Cứ đi tiếp với `shared = null` như thể không
  // có token; phần giải thích nằm ở dưới, SAU khi loader đã nói là không có
  // quyền nào cả.
  const guest =
    !user && shared
      ? { kind: "guest" as const, courseId: shared.courseId, slug, token: shareToken }
      : null;

  // Người ĐÃ ĐĂNG NHẬP cầm token hợp lệ nhưng chưa có quyền xem nội dung.
  let shareGranted = false;
  if (user && shared) {
    const access = await getCourseViewAccess(shared.courseId, user);
    const alreadyIn = Boolean(access?.isOwnerOrAdmin || access?.canViewContent);
    if (!alreadyIn) {
      if (canEnrollByRole(user)) {
        // Luật L3: khoá DRAFT thì ghi danh cũng vô ích — `canViewContent` trả
        // false cho DRAFT KỂ CẢ khi đã ghi danh (course-access.ts:78), nên cho
        // ghi danh sẽ đẻ ra trạng thái đọc-được-nhưng-ghi-403. Nói thẳng ra.
        if (shared.visibility === "DRAFT") return <ShareLinkNotice kind="draft" />;
        // Luật L1: người ghi danh ĐƯỢC thì phải ghi danh, không cho xem chay —
        // `getLessonGate` không biết tới token nên mọi API ghi sẽ 403 và học
        // xong mất sạch. Player KHÔNG được dựng ở nhánh này.
        return <ShareClaimGate courseId={shared.courseId} shareToken={shareToken!} />;
      }
      // Luật L2: vai `teacher` không phải nhân sự KHÔNG ghi danh được
      // (`assertLearner`), nên token cấp quyền XEM. Đúng bằng ngoại lệ "giáo viên
      // được mời" đã có ở course-access.ts:80 — không sinh chênh lệch đọc/ghi mới.
      shareGranted = true;
    }
  }

  // Mô phỏng học sinh chặt (D-349). Truyền thẳng vào loader vì nó quyết định cổng
  // gating; với người KHÔNG phải nhân sự, loader trả isOwnerOrAdmin=false nên cờ
  // này vô nghĩa — họ vốn đã chịu mọi hạn chế. `preview` bên dưới chốt lại lần nữa.
  const wantsSimulate = sp.preview === "1" && sp.simulate === "1";
  const data = await getCoursePlayerData(slug, user, {
    guest,
    simulate: wantsSimulate,
    shareGranted,
  });
  if (!data) {
    // Đến bằng một link chia sẻ mà không có quyền nào khác ⇒ nói cho họ biết
    // link đã hết hiệu lực, đừng ném ra "trang không tồn tại". Không có token
    // thì giữ nguyên `notFound()` như cũ — không làm lộ sự tồn tại của khoá.
    if (shareToken) return <ShareLinkNotice kind="invalid" />;
    notFound();
  }

  if (isTrialGuest && trialInfo) {
    data.modules = redactForTrial(data.modules, trialInfo.lessonId);
    data.courseAttachments = [];
  }

  const isGuest = (!user && !!guest) || isTrialGuest;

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
  const requiredLessonIds = flat.filter((f) => !f.lesson.optional).map((f) => f.lesson.id);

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
    isTrialGuest || index <= 0
      ? null
      : `/courses/${slug}/learn?lesson=${flat[index - 1].lesson.id}${navSuffix}`;
  const nextHref =
    isTrialGuest || index < 0 || index >= flat.length - 1
      ? null
      : `/courses/${slug}/learn?lesson=${flat[index + 1].lesson.id}${navSuffix}`;

  // The lesson body is fetched only when accessible (gating enforced again
  // server-side). Every type in LESSON_TYPES_WITH_BODY stores its body the same
  // way a READING body is stored (R2 block JSON): ASSIGNMENT instructions,
  // DISCUSSION intro, VIDEO/AUDIO instructions — rendered above the submit form,
  // chat frame or player respectively.
  let content: unknown = null;
  // Khoá HIỆU LỰC 3 tầng (D-410) — KHÔNG phải khoá chương: trang này đọc R2 thẳng,
  // không đi qua getLessonGate, nên nhóm/bài khoá cũng phải chặn lần đọc này.
  if (current && lessonTypeHasBody(current.lesson.type) && !current.lesson.lock.locked) {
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

  const courseBackHref =
    isGuest && shareToken ? `/courses/${slug}?share=${shareToken}` : `/courses/${slug}`;

  return (
    <SkinThemeProvider skinId={skinId}>
      <PlayerShell
        courseId={data.course.id}
        courseSlug={slug}
        courseTitle={data.course.title}
        backHref={courseBackHref}
        shareToken={isTrialGuest ? undefined : isGuest ? shareToken : undefined}
        accentKey={data.course.accentKey}
        shareTitle={data.course.title}
        sharePrivate={data.course.visibility !== "PUBLIC"}
        initialSettings={initialSettings}
        resetDefaults={resetDefaults}
        courseBg={normalizeCourseBackground(data.course)}
        isGuest={isGuest}
        isTrial={isTrialGuest}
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
            guestShareToken={isTrialGuest ? undefined : isGuest ? shareToken : undefined}
            backHref={courseBackHref}
            trial={trialInfo}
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
                shareToken={isTrialGuest ? null : isGuest ? (shareToken ?? null) : null}
                prevHref={prevHref}
                nextHref={nextHref}
                progressCompleted={data.progress.completed}
                progressTotal={data.progress.total}
                requiredCompleted={data.progress.requiredCompleted}
                requiredTotal={data.progress.requiredTotal}
                requiredLessonIds={requiredLessonIds}
                courseAttachments={data.courseAttachments}
                hasCertificate={data.hasCertificate}
                trialEnrollHref={trialInfo?.enrollHref}
              />
            </TrashedMediaProvider>
          )
        }
      />
    </SkinThemeProvider>
  );
}
