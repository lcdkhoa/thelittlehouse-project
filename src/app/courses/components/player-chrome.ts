import "server-only";

import { getRequestBrand } from "@/brands/server";
import { FEATURES } from "@/configs/features";
import {
  courseDefaultsFromOwner,
  type CourseSettings,
  DEFAULT_COURSE_SETTINGS,
  normalizeCourseSettings,
} from "@/lib/course-settings";
import { hasFeatureForTier } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";
import { resolveSkinId } from "@/themes/registry";

/**
 * The chrome props `PlayerShell` + `SkinThemeProvider` need for the course
 * player (`/learn`), resolved once: viewing settings and the owner-tier skin.
 * Kept here rather than inline in the page. (The content background is NOT
 * here — it is a column on `Course`, read straight off the player data.)
 */
export type PlayerChrome = {
  skinId: string;
  initialSettings: CourseSettings;
  resetDefaults: CourseSettings;
};

/**
 * Viewing settings resolution (see the inline notes on each step):
 *  - The course "default look" = the owner's own saved settings (reading fields
 *    only), inherited by any learner who hasn't customized anything.
 *  - A learner with a personal row uses it; the owner edits the course default
 *    directly (their row IS it).
 *  - The owner-tier theme skin (D-181) follows the course, not the viewer (no
 *    admin bypass on the skin).
 */
export async function resolvePlayerChrome(
  courseId: string,
  ownerId: string | null,
  user: { id: string; role: string } | null,
): Promise<PlayerChrome> {
  const isCourseOwner = !!user && user.id === ownerId;

  const viewerRow = user
    ? await prisma.courseSetting.findUnique({
        where: { userId_courseId: { userId: user.id, courseId } },
      })
    : null;
  const ownerRow = ownerId
    ? isCourseOwner
      ? viewerRow
      : await prisma.courseSetting.findUnique({
          where: { userId_courseId: { userId: ownerId, courseId } },
        })
    : null;
  const courseDefaults = courseDefaultsFromOwner(normalizeCourseSettings(ownerRow));
  const initialSettings = viewerRow ? normalizeCourseSettings(viewerRow) : courseDefaults;

  const owner = ownerId
    ? await prisma.user.findUnique({
        where: { id: ownerId },
        select: { tier: true, tierExpiresAt: true, themePreset: true },
      })
    : null;
  const ownerThemeCanUse = await hasFeatureForTier(
    effectiveTier(owner?.tier, owner?.tierExpiresAt, new Date()),
    FEATURES.CUSTOMIZE_APPEARANCE,
  );
  const brand = await getRequestBrand();
  const skinId = resolveSkinId({
    themePreset: owner?.themePreset ?? null,
    canUse: ownerThemeCanUse,
    hostBrandId: brand.id,
  });
  // "Reset" restores the inherited course default for learners; the owner resets
  // to the system default (they define the course default).
  const resetDefaults = isCourseOwner ? DEFAULT_COURSE_SETTINGS : courseDefaults;

  return { skinId, initialSettings, resetDefaults };
}
