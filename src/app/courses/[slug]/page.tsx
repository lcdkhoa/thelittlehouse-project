import { Box } from "@mui/material";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import {
  getCoursePlayerData,
  type PlayerLesson,
  type PlayerModule,
} from "@/utils/get-course-player";
import { readLessonContent } from "@/utils/lesson-content";
import LessonPane from "../components/LessonPane";
import PlayerProgressBar from "../components/PlayerProgressBar";
import PlayerRail from "../components/PlayerRail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ lesson?: string | string[]; preview?: string | string[] }>;
};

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

  // Flatten lessons in display order to drive selection + prev/next nav.
  const flat: { lesson: PlayerLesson; module: PlayerModule }[] = [];
  data.modules.forEach((m) => m.lessons.forEach((lesson) => flat.push({ lesson, module: m })));

  let index = -1;
  if (requestedLessonId) index = flat.findIndex((f) => f.lesson.id === requestedLessonId);
  if (index < 0 && data.resumeLessonId)
    index = flat.findIndex((f) => f.lesson.id === data.resumeLessonId);
  if (index < 0 && flat.length > 0) index = 0;

  const current = index >= 0 ? flat[index] : null;
  // Keep preview mode sticky across in-player navigation — otherwise clicking a
  // lesson drops ?preview=1 and the visit gets tracked as real progress.
  const previewSuffix = preview ? "&preview=1" : "";
  const prevHref =
    index > 0 ? `/courses/${slug}?lesson=${flat[index - 1].lesson.id}${previewSuffix}` : null;
  const nextHref =
    index >= 0 && index < flat.length - 1
      ? `/courses/${slug}?lesson=${flat[index + 1].lesson.id}${previewSuffix}`
      : null;

  // Reading body is fetched only when accessible (gating enforced again server-side).
  let content: unknown = null;
  if (current && current.lesson.type === "READING" && !current.module.lock.locked) {
    content = await readLessonContent(data.course.id, current.lesson.id);
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "calc(100vh - 64px)" }}>
      <PlayerProgressBar
        completed={data.progress.completed}
        total={data.progress.total}
        title={current?.lesson.title ?? data.course.title}
      />
      <Box
        sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: { xs: "column", md: "row" } }}
      >
        <PlayerRail
          modules={data.modules}
          currentLessonId={current?.lesson.id ?? null}
          courseSlug={slug}
          courseTitle={data.course.title}
          preview={preview}
        />
        <LessonPane
          courseId={data.course.id}
          lesson={current?.lesson ?? null}
          module={current?.module ?? null}
          content={content}
          enrolled={data.enrolled}
          isAuthenticated={Boolean(user)}
          currentUserId={user?.id ?? null}
          canModerate={data.isOwnerOrAdmin}
          preview={preview}
          prevHref={prevHref}
          nextHref={nextHref}
        />
      </Box>
    </Box>
  );
}
