import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getRequestBrand } from "@/brands/server";
import { FEATURES } from "@/configs/features";
import { getCurrentUser } from "@/lib/auth";
import { hasFeatureForTier } from "@/lib/entitlements";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import { effectiveTier } from "@/lib/subscription-core";
import { resolveSkinId } from "@/themes/registry";
import SkinThemeProvider from "@/themes/SkinThemeProvider";
import { getCourseOverviewData } from "@/utils/get-course-overview";
import CourseOverview from "../components/overview/CourseOverview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Course overview (landing) page — D-147. Public for PUBLIC courses (the
 * middleware allowlists this path); PRIVATE/DRAFT return 404 to unauthorized
 * viewers via the loader. The player lives at /courses/[slug]/learn.
 */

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
  // Resolve metadata through the SAME access-checked loader as the page (cached,
  // so this is not an extra query): a PRIVATE/DRAFT course the viewer can't see
  // returns null → empty metadata, so its title/excerpt/cover never leak into
  // the 404 response's <head> (Next applies segment metadata even on notFound).
  // See D-147 review S1.
  const user = await getCurrentUser();
  const data = await getCourseOverviewData(slug, user);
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

async function CourseOverviewPage$inner({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const sp = await searchParams;

  // Compatibility redirect: this URL used to BE the player, and old deep links
  // (bookmarks, notification ctaUrls persisted in the DB) still carry player
  // query params. Forward them to /learn before doing any work.
  if (sp.lesson !== undefined || sp.view !== undefined || sp.preview !== undefined) {
    const q = new URLSearchParams();
    if (typeof sp.lesson === "string") q.set("lesson", sp.lesson);
    if (typeof sp.view === "string") q.set("view", sp.view);
    if (typeof sp.preview === "string") q.set("preview", sp.preview);
    const qs = q.toString();
    redirect(`/courses/${slug}/learn${qs ? `?${qs}` : ""}`);
  }

  const user = await getCurrentUser();
  const data = await getCourseOverviewData(slug, user);
  if (!data) {
    // An anonymous visitor hitting an existing-but-not-viewable course (PRIVATE
    // invite link, DRAFT) is sent to sign in and back — otherwise a shared
    // invite link dead-ends at 404. A nonexistent slug still 404s (no existence
    // leak), and a signed-in user who lacks access also 404s (login won't help).
    // See D-147 review B1.
    if (!user) {
      const exists = await getTenantDb().course.findUnique({
        where: { slug },
        select: { id: true },
      });
      if (exists) redirect(`/login?next=${encodeURIComponent(`/courses/${slug}`)}`);
    }
    notFound();
  }

  // Owner-tier theme skin (D-181): the course adopts its owner's chosen skin
  // when the owner's effective tier may customize; else the host brand skin.
  // `ownerTheme` is server-only and is stripped before serializing to the client.
  const { ownerTheme, ...publicData } = data;
  const brand = await getRequestBrand();
  const ownerCanUse = await hasFeatureForTier(
    effectiveTier(ownerTheme.tier, ownerTheme.tierExpiresAt, new Date()),
    FEATURES.CUSTOMIZE_APPEARANCE,
  );
  const skinId = resolveSkinId({
    themePreset: ownerTheme.themePreset,
    canUse: ownerCanUse,
    hostBrandId: brand.id,
  });

  return (
    <SkinThemeProvider skinId={skinId}>
      <CourseOverview
        data={JSON.parse(JSON.stringify(publicData))}
        isAuthenticated={Boolean(user)}
        viewerRole={user?.role ?? null}
      />
    </SkinThemeProvider>
  );
}

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function CourseOverviewPage(
  ...args: Parameters<typeof CourseOverviewPage$inner>
) {
  return runRequestTenant(() => CourseOverviewPage$inner(...args));
}
