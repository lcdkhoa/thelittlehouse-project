import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getRequestBrand } from "@/brands/server";
import { resolveSkinId } from "@/themes/registry";
import SkinThemeProvider from "@/themes/SkinThemeProvider";
import { getCurrentUser } from "@/lib/auth";
import {
  courseDefaultsFromOwner,
  DEFAULT_COURSE_SETTINGS,
  normalizeCourseSettings,
} from "@/lib/course-settings";
import { hasFeatureForTier } from "@/lib/entitlements";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";
import { FEATURES } from "@/configs/features";
import {
  getCoursePlayerData,
  type PlayerLesson,
  type PlayerModule,
} from "@/utils/get-course-player";
import { readLessonContent } from "@/utils/lesson-content";
import LessonPane from "../../components/LessonPane";
import MyGrades from "../../components/MyGrades";
import CourseNotes from "../../components/notes/CourseNotes";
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

  // Viewing settings resolution:
  //  - The course "default look" = the owner's own saved settings (appearance
  //    only), so a learner who hasn't customized anything inherits the author's
  //    background/theme/font/width.
  //  - A learner who has saved a personal row uses it (it was seeded from the
  //    course default when first created, then patched by their changes).
  //  - The owner themselves edits the course default directly (their row IS it).
  const isCourseOwner = !!user && user.id === data.course.ownerId;
  const viewerRow = user
    ? await prisma.courseSetting.findUnique({
        where: { userId_courseId: { userId: user.id, courseId: data.course.id } },
      })
    : null;
  const ownerRow = data.course.ownerId
    ? isCourseOwner
      ? viewerRow
      : await prisma.courseSetting.findUnique({
          where: { userId_courseId: { userId: data.course.ownerId, courseId: data.course.id } },
        })
    : null;
  const courseDefaults = courseDefaultsFromOwner(normalizeCourseSettings(ownerRow));
  const initialSettings = viewerRow ? normalizeCourseSettings(viewerRow) : courseDefaults;
  // Content-background customization is unlocked per COURSE by the owner's plan
  // (customize_appearance, D-152): a premium+ teacher's course lets every
  // learner restyle it; on a free teacher's course the option is hidden — no
  // learner upsell. Admins always see it. Mirrors the PUT settings gate.
  const owner = data.course.ownerId
    ? await prisma.user.findUnique({
        where: { id: data.course.ownerId },
        select: { tier: true, tierExpiresAt: true, themePreset: true },
      })
    : null;
  const ownerThemeCanUse = await hasFeatureForTier(
    effectiveTier(owner?.tier, owner?.tierExpiresAt, new Date()),
    FEATURES.CUSTOMIZE_APPEARANCE,
  );
  const canCustomizeBg = user?.role === "admin" || ownerThemeCanUse;
  // Owner-tier theme skin (D-181): the player adopts the owner's chosen skin
  // when their tier may customize; else the host brand skin. Resolved on the
  // OWNER's tier (no admin bypass — the skin follows the course, not the viewer).
  const brand = await getRequestBrand();
  const skinId = resolveSkinId({
    themePreset: owner?.themePreset ?? null,
    canUse: ownerThemeCanUse,
    hostBrandId: brand.id,
  });
  // "Reset" restores the inherited course default for learners; the owner resets
  // to the system default (they define the course default).
  const resetDefaults = isCourseOwner ? DEFAULT_COURSE_SETTINGS : courseDefaults;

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
            showGrades={Boolean(user) && !preview}
            gradesActive={showGrades}
            showNotes={Boolean(user) && !preview}
            notesActive={showNotes}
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
