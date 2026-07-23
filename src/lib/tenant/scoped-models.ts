/**
 * SCOPED_MODELS: Set of 34 Prisma model names that carry a tenantId and must be tenant-filtered.
 * These are the tenant-scoped entities in the multi-tenant schema (P1b).
 */
const SCOPED_MODEL_NAMES = [
  // Core entities
  "User",
  "Category",
  "CourseSeries",
  "Course",
  "CourseFavorite",
  "LessonNote",
  "CourseInvite",
  "AdminAuditLog",
  "CourseSetting",
  "CourseProctorConfig",
  "CourseCertConfig",
  "Certificate",
  "CertRevocationRequest",
  // Course structure
  "Module",
  "Lesson",
  "MediaAsset",
  "Section",
  // Quizzes
  "Quiz",
  "Question",
  "QuestionOption",
  "BankQuestion",
  "BankQuestionOption",
  // Assignments
  "Assignment",
  "Submission",
  // Enrollment & progress
  "Enrollment",
  "LessonProgress",
  "QuizAttempt",
  // Discussion & communication
  "DiscussionMessage",
  "ModuleUnlock",
  "Notification",
  "NotificationReceipt",
  "NotificationPreference",
  "CourseTeacher",
  "LiveSession",
] as const;

export const SCOPED_MODELS: ReadonlySet<string> = new Set(
  SCOPED_MODEL_NAMES
);

export function isScopedModel(model: string): boolean {
  return SCOPED_MODELS.has(model);
}
