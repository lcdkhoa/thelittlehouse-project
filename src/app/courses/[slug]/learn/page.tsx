import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SkinThemeProvider from "@/themes/SkinThemeProvider";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import {
  getCoursePlayerData,
  type PlayerLesson,
  type PlayerModule,
} from "@/utils/get-course-player";
import { readLessonContent } from "@/utils/lesson-content";
import LessonPane from "../../components/LessonPane";
import MyGrades from "../../components/MyGrades";
import CourseNotes from "../../components/notes/CourseNotes";
import { resolvePlayerChrome } from "../../components/player-chrome";
import PlayerProgressBar from "../../components/PlayerProgressBar";
import PlayerRail from "../../components/PlayerRail";
import PlayerShell from "../../components/PlayerShell";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    lesson?: string | string[];
    preview?: string | string[];
    view?: string | string[];
  }>;
};

async function generateMetadata$inner({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  // `slug` is re-scoped to the composite `tenant_course_slug` (P1a) — findFirst
  // so the tenant extension scopes the lookup to the current tenant.
  const course = await getTenantDb().course.findFirst({
    where: { slug },
    select: { title: true },
  });
  if (!course) return {};
  return pageTitleFromLabel(course.title);
}

async function CoursePlayerPage$inner({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const sp = await searchParams;
  const requestedLessonId = typeof sp.lesson === "string" ? sp.lesson : undefined;

  const user = await getCurrentUser();
  const data = await getCoursePlayerData(slug, user);
  if (!data) notFound();

  // Preview mode: a teacher/admin viewing their own course via the "Xem trước"
  // button. Learning activity is not persisted. Honored only for owner/admin so
  // students can't append ?preview=1 to dodge their own progress tracking.
  const preview = sp.preview === "1" && data.isOwnerOrAdmin;
  // Student "My grades" pane (see Phase 11). Shown to authenticated, non-preview
  // learners in place of the lesson pane; the rail keeps the course structure.
  const showGrades = sp.view === "grades" && Boolean(user) && !preview;
  // Course-wide "My notes" pane (D-145) — same audience as grades.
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
  const previewSuffix = preview ? "&preview=1" : "";
  const prevHref =
    index > 0 ? `/courses/${slug}/learn?lesson=${flat[index - 1].lesson.id}${previewSuffix}` : null;
  const nextHref =
    index >= 0 && index < flat.length - 1
      ? `/courses/${slug}/learn?lesson=${flat[index + 1].lesson.id}${previewSuffix}`
      : null;

  // Reading/assignment/discussion body is fetched only when accessible (gating
  // enforced again server-side). ASSIGNMENT lessons store their instructions and
  // DISCUSSION lessons store their intro/prompt the same way a READING body is
  // stored (R2 block JSON), rendered above the submit form / chat frame.
  let content: unknown = null;
  if (
    current &&
    (current.lesson.type === "READING" ||
      current.lesson.type === "ASSIGNMENT" ||
      current.lesson.type === "DISCUSSION") &&
    !current.module.lock.locked
  ) {
    content = await readLessonContent(data.course.id, current.lesson.id);
  }

  // Viewing settings + owner-tier skin + background-customization gate
  // (see player-chrome.ts).
  const { skinId, initialSettings, resetDefaults, canCustomizeBg } = await resolvePlayerChrome(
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
        canCustomizeBg={canCustomizeBg}
        progress={
          <PlayerProgressBar
            completed={data.progress.completed}
            total={data.progress.total}
            byType={data.progress.byType}
            courseId={data.course.id}
            preview={preview}
          />
        }
        rail={
          <PlayerRail
            modules={data.modules}
            currentLessonId={showGrades || showNotes ? null : (current?.lesson.id ?? null)}
            courseSlug={slug}
            courseTitle={data.course.title}
            preview={preview}
            backHref={`/courses/${slug}`}
          />
        }
        pane={
          showGrades ? (
            <MyGrades courseId={data.course.id} />
          ) : showNotes ? (
            <CourseNotes courseId={data.course.id} courseSlug={slug} />
          ) : (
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
              prevHref={prevHref}
              nextHref={nextHref}
              progressCompleted={data.progress.completed}
              progressTotal={data.progress.total}
            />
          )
        }
      />
    </SkinThemeProvider>
  );
}

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function CoursePlayerPage(...args: Parameters<typeof CoursePlayerPage$inner>) {
  return runRequestTenant(() => CoursePlayerPage$inner(...args));
}
