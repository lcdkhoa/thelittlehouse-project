import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getRequestBrand } from "@/brands/server";
import { getCurrentUser } from "@/lib/auth";
import { getTrialLesson } from "@/lib/course-trial";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import { resolveSkinId } from "@/themes/registry";
import SkinThemeProvider from "@/themes/SkinThemeProvider";
import { resolveSharedCourse } from "@/lib/share-access";
import { getCourseOverviewData } from "@/utils/get-course-overview";
import CourseOverview from "../components/overview/CourseOverview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Course overview (landing) page — D-147, D-443. Public for PUBLIC courses
 * (the middleware allowlists this path); PRIVATE/DRAFT return 404 to unauthorized
 * viewers via the loader, unless accessed via a valid guest share token.
 * The player lives at /courses/[slug]/learn.
 */

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    lesson?: string | string[];
    preview?: string | string[];
    view?: string | string[];
    share?: string | string[];
  }>;
};

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const sp = await searchParams;
  const shareToken =
    typeof sp.share === "string" ? sp.share : Array.isArray(sp.share) ? sp.share[0] : undefined;
  const user = await getCurrentUser();
  const shared = !user && shareToken ? await resolveSharedCourse(slug, shareToken) : null;
  const data = await getCourseOverviewData(slug, user, Boolean(shared));
  if (!data) return {};
  const { course } = data;
  const base = await pageTitleFromLabel(course.title);
  return {
    ...base,
    description: course.excerpt,
    openGraph: {
      title: course.title,
      description: course.excerpt,
      ...(course.coverImage ? { images: [course.coverImage] } : {}),
    },
  };
}

export default async function CourseOverviewPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const sp = await searchParams;

  const shareToken =
    typeof sp.share === "string" ? sp.share : Array.isArray(sp.share) ? sp.share[0] : undefined;

  // Compatibility redirect: this URL used to BE the player, and old deep links
  // (bookmarks, notification ctaUrls persisted in the DB) still carry player
  // query params. Forward them to /learn before doing any work.
  // D-443 Guest #9: redirect tương thích giữ `share`.
  if (sp.lesson !== undefined || sp.view !== undefined || sp.preview !== undefined) {
    const q = new URLSearchParams();
    if (typeof sp.lesson === "string") q.set("lesson", sp.lesson);
    if (typeof sp.view === "string") q.set("view", sp.view);
    if (typeof sp.preview === "string") q.set("preview", sp.preview);
    if (shareToken) q.set("share", shareToken);
    const qs = q.toString();
    redirect(`/courses/${slug}/learn${qs ? `?${qs}` : ""}`);
  }

  const user = await getCurrentUser();
  // Guest #9: chỉ khi CHƯA đăng nhập mới dùng token chia sẻ
  const shared = !user && shareToken ? await resolveSharedCourse(slug, shareToken) : null;
  const data = await getCourseOverviewData(slug, user, Boolean(shared));
  if (!data) {
    // An anonymous visitor hitting an existing-but-not-viewable course (PRIVATE
    // invite link, DRAFT) is sent to sign in and back — otherwise a shared
    // invite link dead-ends at 404. A nonexistent slug still 404s (no existence
    // leak), and a signed-in user who lacks access also 404s (login won't help).
    // See D-147 review B1.
    if (!user) {
      const exists = await prisma.course.findUnique({ where: { slug }, select: { id: true } });
      if (exists) redirect(`/login?next=${encodeURIComponent(`/courses/${slug}`)}`);
    }
    notFound();
  }

  const { ownerTheme, ...publicData } = data;
  const brand = await getRequestBrand();
  const skinId = resolveSkinId({
    themePreset: ownerTheme.themePreset,
    canUse: true,
    hostBrandId: brand.id,
  });

  let trialHref: string | null = null;
  if (!user && !shared && publicData.course.visibility === "PUBLIC") {
    const trial = await getTrialLesson({ id: publicData.course.id });
    if (trial) {
      trialHref = `/courses/${slug}/learn?lesson=${trial.lessonId}&trial=1`;
    }
  }

  return (
    <SkinThemeProvider skinId={skinId}>
      <CourseOverview
        data={JSON.parse(JSON.stringify(publicData))}
        isAuthenticated={Boolean(user)}
        viewerRole={user?.role ?? null}
        shareToken={shared ? shareToken : null}
        trialHref={trialHref}
      />
    </SkinThemeProvider>
  );
}
