import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { getLessonContext } from "@/lib/course-access";
import { OwnerEntitlementProvider } from "@/contexts/OwnerEntitlementContext";
import { getCatalog } from "@/lib/entitlements";
import { buildSnapshot } from "@/lib/entitlements-core";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import { bunnySignedHlsUrl } from "@/utils/bunny-stream";
import LessonEditor from "../../components/LessonEditor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function generateMetadata$inner({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  const lesson = await getTenantDb().lesson.findUnique({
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

async function LessonEditorPage$inner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const lesson = await getTenantDb().lesson.findUnique({
    where: { id },
    include: {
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
  const lessonCtx = await getLessonContext(lesson.id);
  const { catalog } = await getCatalog();
  const ownerSnapshot = buildSnapshot(catalog, {
    planKey: lessonCtx?.ownerTier ?? "free",
    isAdmin: false,
  });

  return (
    <OwnerEntitlementProvider snapshot={ownerSnapshot}>
      <LessonEditor
        lesson={{
          id: lesson.id,
          title: lesson.title,
          type: lesson.type,
          optional: lesson.optional,
          estimatedMinutes: lesson.estimatedMinutes,
          videoUrl: lesson.videoUrl,
          bunnyVideoId: lesson.bunnyVideoId,
          audioUrl: lesson.audioUrl,
          completionRule: lesson.completionRule,
          completionThreshold: lesson.completionThreshold,
          completionEnforced: lesson.completionEnforced,
          sectionId: lesson.sectionId,
          moduleTitle: lesson.module.title,
          courseId: lesson.module.course.id,
          courseSlug: lesson.module.course.slug,
        }}
        // Playback-only URL for the preview. Kept separate from `lesson.videoUrl`
        // (the canonical value the editor saves back) because a Bunny URL is signed
        // with an expiring token that must never be persisted (D-194). Re-minted on
        // each render — handleVideoChange already router.refresh()es after a save.
        videoPreviewUrl={
          lesson.bunnyVideoId ? bunnySignedHlsUrl(lesson.bunnyVideoId) : lesson.videoUrl
        }
        sections={lesson.module.sections}
      />
    </OwnerEntitlementProvider>
  );
}

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function LessonEditorPage(...args: Parameters<typeof LessonEditorPage$inner>) {
  return runRequestTenant(() => LessonEditorPage$inner(...args));
}
