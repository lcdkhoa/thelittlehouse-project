/**
 * Per-learner course viewing preferences (reading layout), persisted
 * server-side per (user, course). Shared by the API, the player page, and the
 * client settings context — keep it free of server-only imports.
 *
 * The content *background* is NOT here: it belongs to the course, not the
 * viewer (see `CourseBackground` below).
 */

import { cssHexColor } from "@/utils/css-safe";
import { cssUrl } from "@/utils/css-url";
import type { Theme } from "@mui/material/styles";

export interface CourseSettings {
  fontScale: number; // percent, 80–160
  contentWidth: "narrow" | "comfortable" | "wide";
  focusMode: boolean; // hide the left module rail
  hideWidgets: boolean; // hide the clock widget in the top bar
}

export const DEFAULT_COURSE_SETTINGS: CourseSettings = {
  fontScale: 100,
  contentWidth: "comfortable",
  focusMode: false,
  hideWidgets: false,
};

/**
 * The course's content background — a COURSE property set by its owner in the
 * `/teach` settings drawer (plan-gated: customize_appearance), not a viewer
 * preference. Moved off `CourseSetting` on 2026-07-28: a learner has no
 * subscription, so their settings stay about *learning* (type size, measure)
 * while the look of the course belongs to the teacher who authored it.
 */
export interface CourseBackground {
  bgType: "none" | "color" | "image";
  bgColor: string | null;
  bgImage: string | null;
}

export const DEFAULT_COURSE_BACKGROUND: CourseBackground = {
  bgType: "none",
  bgColor: null,
  bgImage: null,
};

/** Coerce a DB row (string columns aren't narrowed) into a typed background. */
export function normalizeCourseBackground(
  row:
    { bgType?: string | null; bgColor?: string | null; bgImage?: string | null } | null | undefined,
): CourseBackground {
  if (!row) return { ...DEFAULT_COURSE_BACKGROUND };
  return {
    bgType: row.bgType === "color" || row.bgType === "image" ? row.bgType : "none",
    bgColor: row.bgColor ?? null,
    bgImage: row.bgImage ?? null,
  };
}

/**
 * The player ground `sx` for a course background. Empty when unset — or when
 * the stored image is not a usable http(s) URL — so the neutral
 * `background.body` ground shows through.
 */
export function courseBackgroundSx(bg: CourseBackground) {
  if (bg.bgType === "color") {
    const color = cssHexColor(bg.bgColor);
    return color ? { bgcolor: color } : {};
  }
  if (bg.bgType === "image") {
    // Author data: quote and validate it before it reaches CSS (D-460 H2).
    const image = cssUrl(bg.bgImage);
    if (!image) return {};
    return {
      backgroundImage: image,
      backgroundSize: "cover",
      backgroundPosition: "center",
      backgroundAttachment: "fixed",
    };
  }
  return {};
}

/**
 * The course-level default viewing settings, derived from the course owner's own
 * saved settings. Learners inherit these (their "starting look") until they save a
 * personal override. Only the *reading* fields are inherited — the layout
 * toggles (focusMode/hideWidgets) stay personal so a learner never opens a course
 * with, say, the module rail hidden just because the author had it hidden.
 */
export function courseDefaultsFromOwner(owner: CourseSettings): CourseSettings {
  return {
    fontScale: owner.fontScale,
    contentWidth: owner.contentWidth,
    focusMode: DEFAULT_COURSE_SETTINGS.focusMode,
    hideWidgets: DEFAULT_COURSE_SETTINGS.hideWidgets,
  };
}

/**
 * Reading-content max width (px) per `contentWidth` choice — the *inner reading
 * measure* centered inside the full-width lesson card (D-242). Responsive since
 * D-243: this is the **base** (HD / laptop, ≤~1440px); the two maps below widen
 * it in steps so the column doesn't look cramped on large 1900px displays.
 */
export const CONTENT_WIDTH_PX: Record<CourseSettings["contentWidth"], number> = {
  narrow: 620,
  comfortable: 720,
  wide: 820,
};
/** Wider step from ≥1440px. */
export const CONTENT_WIDTH_LG_PX: Record<CourseSettings["contentWidth"], number> = {
  narrow: 700,
  comfortable: 880,
  wide: 1000,
};
/** Widest step from ≥1750px. */
export const CONTENT_WIDTH_XL_PX: Record<CourseSettings["contentWidth"], number> = {
  narrow: 820,
  comfortable: 1040,
  wide: 1240,
};

/**
 * Responsive reading-measure sx (D-243). Applied to the centered text/media
 * block inside the (full-width) lesson card so it grows in steps with the
 * viewport instead of staying pinned at the HD width. Raw `min-width` media
 * queries (not MUI breakpoints) so HD 1366 keeps the base and only genuinely
 * wide screens widen.
 */
export function contentWidthSx(w: CourseSettings["contentWidth"]) {
  return {
    maxWidth: CONTENT_WIDTH_PX[w],
    "@media (min-width:1440px)": { maxWidth: CONTENT_WIDTH_LG_PX[w] },
    "@media (min-width:1750px)": { maxWidth: CONTENT_WIDTH_XL_PX[w] },
  };
}

/**
 * Scrollbar that stays hidden until its container is hovered (D-243), to keep
 * the player calm. `scrollbar-gutter: stable` reserves the track width so
 * content never shifts when the bar fades in. Firefox uses `scrollbar-color`;
 * WebKit uses the pseudo-elements.
 */
export function hoverScrollbarSx(theme: Theme) {
  const divider = (theme.vars ?? theme).palette.divider;
  return {
    scrollbarGutter: "stable",
    scrollbarWidth: "thin" as const,
    scrollbarColor: "transparent transparent",
    "&:hover": { scrollbarColor: `${divider} transparent` },
    "&::-webkit-scrollbar": { width: 8 },
    "&::-webkit-scrollbar-thumb": { backgroundColor: "transparent", borderRadius: 8 },
    "&:hover::-webkit-scrollbar-thumb": { backgroundColor: divider },
  };
}

/**
 * Course-player surface treatment: the left rail, lesson content, and right
 * notes rail render as floating cards on a neutral ground (Coursera-style),
 * rather than flush panes. These constants are centralized here so they can be
 * lifted into a theme skin later — for now they're a fixed preset (a teacher's
 * theme currently controls only color/font/shadow, not shape; see
 * `src/themes/types.ts`).
 */
export const PLAYER_CARD_RADIUS_PX = 28; // desktop card corner radius
export const PLAYER_CARD_RADIUS_XS_PX = 16; // gentler on mobile (near full-bleed)
export const PLAYER_GUTTER = 2.25; // MUI spacing units (18px) — padding + gap around cards

export const FONT_SCALE_MIN = 80;
export const FONT_SCALE_MAX = 160;
export const FONT_SCALE_STEP = 10;

/**
 * Coerce a DB row (whose string columns aren't narrowed) into a typed, fully
 * populated settings object, falling back to defaults for missing/invalid values.
 */
export function normalizeCourseSettings(
  row:
    | {
        fontScale?: number | null;
        contentWidth?: string | null;
        focusMode?: boolean | null;
        hideWidgets?: boolean | null;
      }
    | null
    | undefined,
): CourseSettings {
  const d = DEFAULT_COURSE_SETTINGS;
  if (!row) return { ...d };
  return {
    fontScale: typeof row.fontScale === "number" ? row.fontScale : d.fontScale,
    contentWidth:
      row.contentWidth === "narrow" || row.contentWidth === "wide"
        ? row.contentWidth
        : "comfortable",
    focusMode: !!row.focusMode,
    hideWidgets: !!row.hideWidgets,
  };
}
