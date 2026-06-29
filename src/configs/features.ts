/**
 * Stable feature keys referenced by code (requireFeature / FeatureGate / useFeature).
 * The keys live here for type-safety; which plan unlocks each one lives in the DB
 * (PlanFeature matrix, admin-editable). Keep keys in sync with the seed and the DB.
 */
export const FEATURES = {
  AD_FREE: "ad_free",
  OFFLINE_DOWNLOAD: "offline_download",
  CERTIFICATES: "certificates",
  UNLIMITED_ATTEMPTS: "unlimited_attempts",
  DISCUSSIONS: "discussions",
  PRIORITY_SUPPORT: "priority_support",
  CREATE_COURSE: "create_course",
  UNLIMITED_COURSES: "unlimited_courses",
  VIDEO_LESSONS: "video_lessons",
  RICH_EDITOR_MATH: "rich_editor_math",
  ADVANCED_QUIZ: "advanced_quiz",
  MODULE_GATING: "module_gating",
  BULK_STUDENT_MGMT: "bulk_student_mgmt",
  ANALYTICS_BASIC: "analytics_basic",
  ANALYTICS_ADVANCED: "analytics_advanced",
  EXPORT_EXCEL: "export_excel",
  EXPORT_DOCX_PDF: "export_docx_pdf",
  REMOVE_BRANDING: "remove_branding",
} as const;

export type FeatureKey = (typeof FEATURES)[keyof typeof FEATURES];

/** Canonical plan keys (hierarchical). */
export const PLAN_KEYS = ["free", "premium", "ultra"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];
