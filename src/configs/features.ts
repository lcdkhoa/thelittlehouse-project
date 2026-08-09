/**
 * Single source of truth for every gated capability. Each feature is declared
 * exactly once with its value type, fail-closed default, and light metadata.
 * WHICH plan unlocks/sets each one lives in the DB (admin-editable); the type
 * and default live here for compile-time safety. Keep keys in sync with the
 * seed and the DB Feature rows.
 */

export type FeatureValueType = "boolean" | "number" | "enum";

/**
 * Feature grouping. Code-owned (not free-text in the DB) so the admin UI and any
 * future surface can group/reference features by a stable, typed value. Display
 * labels live in i18n under `features.category.<value>` (vi + en). The declared
 * order here is also the display order of the groups.
 */
export enum FeatureCategory {
  Teaching = "teaching",
  Authoring = "authoring",
  Learning = "learning",
  Account = "account",
  Customize = "customize",
  Support = "support",
}

/** Group display order (mirrors the enum declaration order). */
export const FEATURE_CATEGORY_ORDER: readonly FeatureCategory[] = [
  FeatureCategory.Teaching,
  FeatureCategory.Authoring,
  FeatureCategory.Learning,
  FeatureCategory.Account,
  FeatureCategory.Customize,
  FeatureCategory.Support,
];

export interface FeatureDef {
  /** Stable key — mirrored as a Feature.key row in the DB. */
  key: string;
  type: FeatureValueType;
  /** Fail-closed value: anonymous users, unknown tier, or missing DB row.
   *  MUST equal the free/baseline value. boolean→false, number→free limit, enum→base option. */
  default: boolean | number | string;
  /** enum only — allowed values (a DB value must be one of these). */
  options?: readonly string[];
  /** number only — display unit on /pricing (e.g. "lần", "thiết bị", "MB"). */
  unit?: string;
  /** Grouping (code-owned). Drives the admin UI group headers. */
  category: FeatureCategory;
}

export const FEATURE_REGISTRY = {
  rich_editor_math: {
    key: "rich_editor_math",
    type: "boolean",
    default: false,
    category: FeatureCategory.Authoring,
  },
  device_limit: {
    key: "device_limit",
    type: "number",
    default: 1,
    unit: "device",
    category: FeatureCategory.Account,
  },
  // Max enrolled students in ONE course. Set equal to max_active_students so
  // splitting a class across courses can't dodge the account-level cap (D-272).
  max_students_per_course: {
    key: "max_students_per_course",
    type: "number",
    default: 15,
    unit: "student",
    category: FeatureCategory.Teaching,
  },
  // ── D-272: the account-level pricing axis ──
  // Max DISTINCT students with at least one learning activity in the last 30
  // days, counted across ALL courses an owner owns. This — not course count —
  // is what correlates with the teacher's revenue (D-269). Enforced on enroll,
  // resolved on the course OWNER's tier. See src/lib/usage-metering.ts.
  max_active_students: {
    key: "max_active_students",
    type: "number",
    default: 15,
    unit: "student",
    category: FeatureCategory.Teaching,
  },
  // Number of PRIVATE (invite-only) courses an owner may have. free = 0 (can't
  // set a course to Private at all); enforced when visibility flips to PRIVATE.
  // "Unlimited" is just a large admin-editable number (default 1000).
  max_private_courses: {
    key: "max_private_courses",
    type: "number",
    default: 1,
    unit: "course",
    category: FeatureCategory.Teaching,
  },
  // Whether a teacher may lock a module behind a password and/or a scheduled
  // release window (Module.passwordHash / availableFrom / availableUntil).
  module_access_lock: {
    key: "module_access_lock",
    type: "boolean",
    default: false,
    category: FeatureCategory.Teaching,
  },
  autosave: {
    key: "autosave",
    type: "boolean",
    default: false,
    category: FeatureCategory.Authoring,
  },
  quiz_import_docx: {
    key: "quiz_import_docx",
    type: "boolean",
    default: false,
    category: FeatureCategory.Authoring,
  },
  // Whether a teacher may attach images/videos to quiz questions & answers
  // (D-140). Gated when saving a quiz/bank question that carries any media;
  // removing media is never gated (module_access_lock pattern).
  quiz_media: {
    key: "quiz_media",
    type: "boolean",
    default: false,
    category: FeatureCategory.Authoring,
  },
  // Whether a teacher may embed allowlisted third-party interactive content
  // (PhET/GeoGebra/Desmos/…) into a reading lesson body. Gated on the course
  // OWNER's tier, and — by owner decision — enforced CLIENT-SIDE ONLY; the
  // server only enforces the allowlist. See the 2026-08-04 embed spec §6.2/§9.6.
  external_embed: {
    key: "external_embed",
    type: "boolean",
    default: false,
    category: FeatureCategory.Authoring,
  },
  // Course decoration customization. Gates the course accent color and
  // course content background (color/image). Theme skin is free for all users (D-356).
  customize_appearance: {
    key: "customize_appearance",
    type: "boolean",
    default: false,
    category: FeatureCategory.Customize,
  },
  // Subject-specific icon pack for courses. Premium+ tier capability.
  subject_icon_pack: {
    key: "subject_icon_pack",
    type: "boolean",
    default: false,
    category: FeatureCategory.Customize,
  },
  priority_support: {
    key: "priority_support",
    type: "boolean",
    default: false,
    category: FeatureCategory.Support,
  },
  // Whether a course OWNER may issue branded completion certificates for a
  // course (per-course toggle in Course Settings). Gated on the owner's tier.
  course_certificate: {
    key: "course_certificate",
    type: "boolean",
    default: false,
    category: FeatureCategory.Teaching,
  },
  // ── Phase 11: assignments & gradebook (owner-tier gates, D-135) ──
  // Max number of ASSIGNMENT lessons a course may contain. Gated on the
  // course OWNER's tier (like max_students_per_course); enforced on create.
  max_assignments_per_course: {
    key: "max_assignments_per_course",
    type: "number",
    default: 3,
    unit: "assignment",
    category: FeatureCategory.Teaching,
  },
  // Whether a teacher may attach a grading rubric to an assignment. Gated when
  // saving a non-null rubric; clearing is never gated (module_access_lock pattern).
  grading_rubric: {
    key: "grading_rubric",
    type: "boolean",
    default: false,
    category: FeatureCategory.Teaching,
  },
  // Whether a teacher may export the course gradebook as CSV (Ultra only).
  gradebook_export: {
    key: "gradebook_export",
    type: "boolean",
    default: false,
    category: FeatureCategory.Teaching,
  },
  // ── Phase 12: question bank & exams (owner-tier gates, D-137) ──
  // Max number of questions a teacher may keep in their personal bank. Enforced
  // on bank create/import (counts the owner's BankQuestion rows).
  question_bank_size: {
    key: "question_bank_size",
    type: "number",
    default: 150,
    unit: "question",
    category: FeatureCategory.Authoring,
  },
  // Whether a quiz may use randomized draws: pool size + shuffle questions/options.
  // The plain time limit is NOT gated (baseline exam hygiene).
  quiz_random_pool: {
    key: "quiz_random_pool",
    type: "boolean",
    default: false,
    category: FeatureCategory.Authoring,
  },
  // Whether a teacher may author interactive CHART questions (pie/bar/area,
  // D-141). Gated when saving a quiz/bank question of type CHART; players
  // render existing CHART questions for all learners regardless of tier.
  interactive_chart: {
    key: "interactive_chart",
    type: "boolean",
    default: false,
    category: FeatureCategory.Authoring,
  },
  // Whether a teacher may author drag-and-drop CLASSIFICATION questions (drag
  // cards into category bins). Gated when saving a quiz/bank question of type
  // CLASSIFICATION; players render existing ones for all learners regardless.
  interactive_classification: {
    key: "interactive_classification",
    type: "boolean",
    default: false,
    category: FeatureCategory.Authoring,
  },
  // Whether a teacher may author GROUP questions (one shared stimulus + several
  // heterogeneous sub-exercises). Gated when saving a quiz/bank question of type
  // GROUP; players render existing ones for all learners regardless.
  question_groups: {
    key: "question_groups",
    type: "boolean",
    default: false,
    category: FeatureCategory.Authoring,
  },
  // Whether a course may run proctored quizzes (D-182): poisoned clipboard copies,
  // tab-away tracking + a re-entry pledge, per-question timing, and a teacher
  // integrity report. Config lives on CourseProctorConfig; resolved on the course
  // OWNER's tier — a learner of any tier is proctored if the course enables it.
  // Deterrence + evidence, never prevention (screenshots/second devices are undetectable).
  quiz_proctoring: {
    key: "quiz_proctoring",
    type: "boolean",
    default: false,
    category: FeatureCategory.Teaching,
  },
  // ── Phase 13: class & communication (owner-tier gates, D-139) ──
  // Whether a course announcement may ALSO be emailed to enrolled students (the
  // in-app bell announcement itself is free baseline). Gated when sendEmail=true.
  announcement_email: {
    key: "announcement_email",
    type: "boolean",
    default: false,
    category: FeatureCategory.Teaching,
  },
  // Max number of co-teachers (trợ giảng) an owner may invite to a course
  // (counts PENDING + ACCEPTED). Resolved on the course OWNER's tier. free = 0
  // (co-teachers disabled).
  co_teachers_per_course: {
    key: "co_teachers_per_course",
    type: "number",
    default: 0,
    unit: "person",
    category: FeatureCategory.Teaching,
  },
  // Whether a course may schedule live sessions (calendar + external join link).
  // Gated on the owner's tier when creating/updating a session; students always
  // see scheduled sessions regardless of their own tier.
  live_sessions: {
    key: "live_sessions",
    type: "boolean",
    default: false,
    category: FeatureCategory.Teaching,
  },
  // Whether a course OWNER may download a full course backup (structure +
  // content, no student data) and restore it back into the same course.
  // Owner-only (not co-teachers), gated on the owner's tier. Ultra only.
  course_backup_restore: {
    key: "course_backup_restore",
    type: "boolean",
    default: false,
    category: FeatureCategory.Authoring,
  },
  // Max size (MB) of a single audio file a teacher may upload for an AUDIO
  // lesson or a quiz audio attachment (D-192). free 10 / premium 50 / ultra 200.
  // Resolved on the course-OWNER tier for course-scoped uploads, actor tier for
  // question-bank uploads. Direct-link audio (no upload) is never gated.
  audio_upload_max_mb: {
    key: "audio_upload_max_mb",
    type: "number",
    default: 20,
    unit: "MB",
    category: FeatureCategory.Authoring,
  },
  // Dung lượng tối đa (MB) của MỘT tệp đính kèm bài học/khoá học (D-329).
  // free 10 / premium 50 / ultra 200. Resolve trên tier của course OWNER (một
  // co-teacher tier thấp hơn vẫn upload được theo hạn mức của chủ khoá).
  // CỐ Ý KHÔNG có boolean gate: đính kèm tài liệu là tính năng Moodle-parity —
  // chặn hẳn ở free làm sản phẩm trông tệ hơn Moodle ở đúng điểm khách so sánh.
  // Tổng dung lượng vẫn bị chặn bởi storage_max_mb.
  lesson_attachment_max_mb: {
    key: "lesson_attachment_max_mb",
    type: "number",
    default: 10,
    unit: "MB",
    category: FeatureCategory.Authoring,
  },
  // Max size (MB) of a single video a teacher may upload to Bunny Stream for a
  // VIDEO lesson (D-193). free 0 (= no upload; YouTube/Vimeo embeds stay free).
  // Resolved on the course-OWNER tier. Direct-link/embed video is never gated.
  video_upload_max_mb: {
    key: "video_upload_max_mb",
    type: "number",
    default: 0,
    unit: "MB",
    category: FeatureCategory.Authoring,
  },
  // Highest resolution a teacher may upload (D-193). Enforced on the source
  // height at upload, resolved on the course-OWNER tier.
  //
  // D-273: 4K was REMOVED from the platform entirely, not merely moved to a
  // higher tier. Encoding one 60-minute lecture at 4K costs ~234.000₫ — more
  // than a whole month's subscription — and this is a teaching platform, not a
  // cinema: 1440p is past the point where lesson content gains anything, and a
  // teacher who genuinely wants 4K can host it on YouTube and embed it (which
  // costs us no egress at all).
  //
  // The upload gate compares PIXEL HEIGHT, not this string — see
  // maxSourceHeight() in src/lib/video-resolution.ts. Adding an option here
  // without adding it there makes the new tier silently unusable.
  video_upload_max_resolution: {
    key: "video_upload_max_resolution",
    type: "enum",
    default: "1080p",
    options: ["1080p", "1440p"] as const,
    category: FeatureCategory.Authoring,
  },
  // Total storage (MB) a teacher's uploaded media (video+audio+image) may occupy
  // across Bunny/R2/Cloudinary (D-198). Summed from MediaAsset.sizeBytes on the
  // OWNER's tier; enforced at every upload route. free 500 / premium 10000 / ultra 60000
  // (D-269 P0.1 — raised from 200/5000/50000; the DB had no rows at all, so every tier
  // silently fail-closed to this default. Default mirrors the free baseline).
  storage_max_mb: {
    key: "storage_max_mb",
    type: "number",
    default: 500,
    unit: "MB",
    category: FeatureCategory.Authoring,
  },
  // ── D-272: the single largest variable cost ──
  // Estimated video-delivery volume (GB) attributed to an owner in a calendar
  // month. WARN-ONLY by design: the figure is an in-app estimate (watch time ×
  // bitrate), not a provider invoice, so it must never hard-block playback for
  // students who did nothing wrong. See src/lib/usage-metering.ts.
  bandwidth_gb_per_month: {
    key: "bandwidth_gb_per_month",
    type: "number",
    default: 5,
    unit: "GB",
    category: FeatureCategory.Authoring,
  },
} as const satisfies Record<string, FeatureDef>;

export type FeatureKey = keyof typeof FEATURE_REGISTRY;

/** Every `unit` actually declared above. i18n's `features.units` must cover it. */
export type FeatureUnit = {
  [K in FeatureKey]: (typeof FEATURE_REGISTRY)[K] extends { unit: infer U extends string }
    ? U
    : never;
}[FeatureKey];

/** Back-compat string-key map: FEATURES.RICH_EDITOR_MATH === "rich_editor_math". */
export const FEATURES = Object.fromEntries(
  Object.values(FEATURE_REGISTRY).map((f) => [f.key.toUpperCase(), f.key]),
) as { [K in FeatureKey as Uppercase<string & K>]: K };

export function featureDef(key: string): FeatureDef | undefined {
  return (FEATURE_REGISTRY as Record<string, FeatureDef>)[key];
}

/** Fail-closed default for a key. Falls back by type when the key is unknown. */
export function registryDefault(key: string): boolean | number | string {
  return featureDef(key)?.default ?? false;
}

/** Canonical plan keys (hierarchical). */
export const PLAN_KEYS = ["free", "premium", "ultra"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];
