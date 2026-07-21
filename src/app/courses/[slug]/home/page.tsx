import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SkinThemeProvider from "@/themes/SkinThemeProvider";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import { getCoursePlayerData } from "@/utils/get-course-player";
import { resolvePlayerChrome } from "../../components/player-chrome";
import PlayerProgressBar from "../../components/PlayerProgressBar";
import PlayerRail from "../../components/PlayerRail";
import PlayerShell from "../../components/PlayerShell";
import CourseHome from "./CourseHome";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ module?: string | string[]; preview?: string | string[] }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = await prisma.course.findUnique({ where: { slug }, select: { title: true } });
  if (!course) return {};
  return pageTitleFromLabel(course.title);
}

/**
 * `/courses/[slug]/home` — Coursera-style material browser (D-221/D-222). Uses
 * the SAME `PlayerShell` chrome as `/learn`: the left rail is `PlayerRail` in
 * BROWSE mode (module titles only, navigating by `?module=` instead of by
 * lesson), and the `pane` is `CourseHome` (the selected module's centered
 * material). Defaults to the first module, or whichever module was requested
 * (e.g. the one holding the in-progress lesson).
 */
export default async function CourseHomePage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const sp = await searchParams;
  const user = await getCurrentUser();
  const data = await getCoursePlayerData(slug, user);
  if (!data) notFound();

  // Preview mode mirrors /learn: only owner/admin can carry it, so students
  // can't dodge progress tracking by appending ?preview=1 themselves.
  const preview = sp.preview === "1" && data.isOwnerOrAdmin;
  const requestedModuleId = typeof sp.module === "string" ? sp.module : undefined;
  const active = data.modules.find((m) => m.id === requestedModuleId) ?? data.modules[0] ?? null;
  const isAuthenticated = Boolean(user);

  // Same chrome resolution as /learn (viewing settings, owner-tier skin, bg gate).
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
            currentLessonId={null}
            courseSlug={slug}
            courseTitle={data.course.title}
            preview={preview}
            browse
            showGrades={isAuthenticated}
            showNotes={isAuthenticated}
            activeModuleId={active?.id ?? null}
          />
        }
        pane={
          <CourseHome
            slug={slug}
            modules={data.modules}
            activeModuleId={active?.id ?? ""}
            preview={preview}
          />
        }
      />
    </SkinThemeProvider>
  );
}
