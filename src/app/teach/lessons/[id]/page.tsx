import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { listClasses } from "@/lib/class-roster";
import { getLessonContext } from "@/lib/course-access";
import { OwnerEntitlementProvider } from "@/contexts/OwnerEntitlementContext";
import { getCatalog } from "@/lib/entitlements";
import { buildSnapshot } from "@/lib/entitlements-core";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import { bunnySignedHlsUrl } from "@/utils/bunny-stream";
import { getCourseDetailById } from "@/utils/get-course";
import { getCourseReadiness } from "@/utils/get-course-readiness";
import { buildCourseOutline, flattenOutline } from "../../components/author/outline";
import LessonEditor from "../../components/LessonEditor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  const lesson = await prisma.lesson.findUnique({
    where: { id },
    select: {
      title: true,
      module: { select: { course: { select: { id: true } } } },
    },
  });
  if (!lesson) return {};

  const allowed =
    user && (user.role === "admin" || (await isCourseTeacher(user.id, lesson.module.course.id)));
  if (!allowed) return {};

  return pageTitleFromLabel(lesson.title, "teach.lesson.editTitle");
}

export default async function LessonEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const lesson = await prisma.lesson.findUnique({
    where: { id },
    include: {
      lastEditedBy: { select: { id: true, name: true } },
      module: {
        select: {
          title: true,
          course: { select: { id: true, slug: true, ownerId: true } },
          sections: { orderBy: { sortOrder: "asc" }, select: { id: true, title: true } },
        },
      },
    },
  });
  if (!lesson) notFound();

  const allowed =
    user && (user.role === "admin" || (await isCourseTeacher(user.id, lesson.module.course.id)));
  if (!allowed) notFound();

  // Quiz authoring gates (media/chart/classification/groups/random-pool) resolve
  // on the course OWNER's tier, never the acting author's (D-203/BUG#5): an
  // ACCEPTED co-teacher authors under the owner's plan, so the client padlocks
  // must mirror the server's requireFeatureForTier(ownerTier, ...) exactly.
  const courseId = lesson.module.course.id;

  async function loadCourseWithReadiness() {
    const course = await getCourseDetailById(courseId, user);
    if (!course) return null;
    const readiness = await getCourseReadiness(course);
    return { course, readiness };
  }

  const [lessonCtx, { catalog }, classes, courseData] = await Promise.all([
    getLessonContext(lesson.id),
    getCatalog(),
    listClasses(courseId),
    loadCourseWithReadiness(),
  ]);

  if (!courseData) notFound();
  const { course, readiness } = courseData;

  const ownerSnapshot = buildSnapshot(catalog, {
    planKey: lessonCtx?.ownerTier ?? "free",
    isAdmin: false,
  });

  const activeClassCount = classes.filter(
    (c) => c.kind === "MANAGED" && c.status === "ACTIVE",
  ).length;

  const isOwner = Boolean(user.role === "admin" || !course.ownerId || course.ownerId === user.id);
  const outline = buildCourseOutline(course.modules, readiness);
  const flatLessons = flattenOutline(outline);
  const editedAt = lesson.lastEditedAt ?? lesson.updatedAt;

  return (
    <OwnerEntitlementProvider snapshot={ownerSnapshot}>
      <LessonEditor
        author={{
          courseTitle: course.title,
          visibility: course.visibility,
          activeClassCount,
          isOwner,
          outline,
          readiness: {
            ready: flatLessons.filter((l) => l.hasContent).length,
            total: flatLessons.length,
          },
        }}
        lesson={{
          id: lesson.id,
          title: lesson.title,
          type: lesson.type,
          optional: lesson.optional,
          estimatedMinutes: lesson.estimatedMinutes,
          videoUrl: lesson.videoUrl,
          bunnyVideoId: lesson.bunnyVideoId,
          audioUrl: lesson.audioUrl,
          audioTranscript: lesson.audioTranscript,
          completionRule: lesson.completionRule,
          completionThreshold: lesson.completionThreshold,
          completionEnforced: lesson.completionEnforced,
          sectionId: lesson.sectionId,
          // Khoá truy cập (D-410): chỉ cờ + lịch, KHÔNG BAO GIỜ passwordHash.
          hasPassword: lesson.passwordHash != null,
          availableFrom: lesson.availableFrom,
          availableUntil: lesson.availableUntil,
          moduleTitle: lesson.module.title,
          courseId: lesson.module.course.id,
          courseSlug: lesson.module.course.slug,
          discussionFields: lesson.discussionFields,
        }}
        // Playback-only URL for the preview. Kept separate from `lesson.videoUrl`
        // (the canonical value the editor saves back) because a Bunny URL is signed
        // with an expiring token that must never be persisted (D-194). Re-minted on
        // each render — handleVideoChange already router.refresh()es after a save.
        videoPreviewUrl={
          lesson.bunnyVideoId ? bunnySignedHlsUrl(lesson.bunnyVideoId) : lesson.videoUrl
        }
        sections={lesson.module.sections}
        viewerId={user.id}
        lastEdited={
          editedAt
            ? {
                at: editedAt.toISOString(),
                by: lesson.lastEditedBy
                  ? { id: lesson.lastEditedBy.id, name: lesson.lastEditedBy.name }
                  : null,
              }
            : undefined
        }
      />
    </OwnerEntitlementProvider>
  );
}
