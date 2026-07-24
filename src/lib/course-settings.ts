/**
 * Per-learner course viewing preferences (background/reading layout),
 * persisted server-side per (user, course). Shared by the API, the player page,
 * and the client settings context — keep it free of server-only imports.
 */

export interface CourseSettings {
  bgType: "none" | "color" | "image";
  bgColor: string | null;
  bgImage: string | null;
  fontScale: number; // percent, 80–160
  contentWidth: "narrow" | "comfortable" | "wide";
  focusMode: boolean; // hide the left module rail
  hideWidgets: boolean; // hide the clock/weather widget in the top bar
}

export const DEFAULT_COURSE_SETTINGS: CourseSettings = {
  bgType: "none",
  bgColor: null,
  bgImage: null,
  fontScale: 100,
  contentWidth: "comfortable",
  focusMode: false,
  hideWidgets: false,
};

/**
 * The course-level default viewing settings, derived from the course owner's own
 * saved settings. Learners inherit these (their "starting look") until they save a
 * personal override. Only the *appearance* fields are inherited — the layout
 * toggles (focusMode/hideWidgets) stay personal so a learner never opens a course
 * with, say, the module rail hidden just because the author had it hidden.
 */
export function courseDefaultsFromOwner(owner: CourseSettings): CourseSettings {
  return {
    bgType: owner.bgType,
    bgColor: owner.bgColor,
    bgImage: owner.bgImage,
    fontScale: owner.fontScale,
    contentWidth: owner.contentWidth,
    focusMode: DEFAULT_COURSE_SETTINGS.focusMode,
    hideWidgets: DEFAULT_COURSE_SETTINGS.hideWidgets,
  };
}

/**
 * Reading-content max width (px) per `contentWidth` choice. This is the *inner
 * reading measure* — the lesson card itself now fills the pane, and this caps
 * the text/media block centered inside it (D-242). `comfortable` sits at a
 * classic ~70-char measure for readability.
 */
export const CONTENT_WIDTH_PX: Record<CourseSettings["contentWidth"], number> = {
  narrow: 640,
  comfortable: 720,
  wide: 1040,
};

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
        bgType?: string | null;
        bgColor?: string | null;
        bgImage?: string | null;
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
    bgType: row.bgType === "color" || row.bgType === "image" ? row.bgType : "none",
    bgColor: row.bgColor ?? null,
    bgImage: row.bgImage ?? null,
    fontScale: typeof row.fontScale === "number" ? row.fontScale : d.fontScale,
    contentWidth:
      row.contentWidth === "narrow" || row.contentWidth === "wide"
        ? row.contentWidth
        : "comfortable",
    focusMode: !!row.focusMode,
    hideWidgets: !!row.hideWidgets,
  };
}
