import { z } from "zod";
import {
  assignmentSchema,
  COMPLETION_RULES,
  discussionFieldsSchema,
  httpUrl,
  LESSON_TYPES,
  mediaFields,
  QUESTION_TYPES,
  questionDataSchema,
} from "@/lib/validation";

/**
 * Shape of the downloadable/restorable course backup file (D-155,
 * docs/superpowers/specs/2026-07-06-course-backup-restore-design.md).
 *
 * Every id here is the REAL production id at export time — restore relies on
 * these being stable to diff-sync against the live course without breaking
 * learner-facing FKs (LessonProgress/QuizAttempt/DiscussionMessage/ModuleUnlock
 * all cascade off Lesson/Module; Submission cascades off Assignment).
 *
 * Deliberately does NOT re-run the full authoring-time business rules from
 * `quizSchema` (FILL_BLANK marker matching, MATCHING pair count, CHART
 * presence) — a backup is data that was already valid when it was saved, so
 * restore only needs structural/type validation, not re-deriving those
 * authoring UX guards.
 */

export const BACKUP_VERSION = 1;

// Sanity caps — bound transaction size / JSON.parse cost, not business limits.
const MAX_MODULES = 100;
const MAX_SECTIONS_PER_MODULE = 50;
const MAX_LESSONS_PER_MODULE = 200;
const MAX_QUESTIONS_PER_QUIZ = 200;
const MAX_OPTIONS_PER_QUESTION = 20;

const id = z.string().min(1);

const backupOptionSchema = z
  .object({
    id,
    text: z.string().trim().min(1),
    isCorrect: z.boolean(),
    sortOrder: z.number().int(),
    ...mediaFields,
  })
  .strict();

const backupQuestionSchema = z
  .object({
    id,
    prompt: z.string().trim().min(1),
    type: z.enum(QUESTION_TYPES),
    explanation: z.string().nullable().optional(),
    points: z.number().int().positive(),
    sortOrder: z.number().int(),
    atSeconds: z.number().int().min(0).nullable().optional(),
    data: questionDataSchema.nullable(),
    options: z.array(backupOptionSchema).max(MAX_OPTIONS_PER_QUESTION),
    ...mediaFields,
  })
  .strict();

const backupQuizSchema = z
  .object({
    id,
    passingScore: z.number().int().min(0).max(100),
    required: z.boolean(),
    timeLimitSeconds: z.number().int().min(0).max(86400).nullable(),
    shuffleQuestions: z.boolean(),
    shuffleOptions: z.boolean(),
    askRetakeReflection: z.boolean().optional(),
    poolSize: z.number().int().min(1).nullable(),
    questions: z.array(backupQuestionSchema).max(MAX_QUESTIONS_PER_QUIZ),
  })
  .strict();

// Reuse the live assignment shape (no business-rule drift) + an id.
const backupAssignmentSchema = assignmentSchema.extend({ id }).strict();

/**
 * Tệp đính kèm trong file backup (D-329).
 *
 * LƯU Ý QUAN TRỌNG: chỉ lưu `r2Key`, KHÔNG lưu bits. Restore trỏ lại đúng object
 * R2 cũ — giống cách videoUrl/audioUrl vẫn làm. Nghĩa là file backup KHÔNG phải
 * bản lưu trữ độc lập: xoá object trên R2 thì bản restore cũng mất tệp. Đổi lại
 * backup vẫn nhẹ (JSON) thay vì phình thành archive vài trăm MB.
 */
const backupAttachmentSchema = z
  .object({
    id,
    name: z.string().trim().min(1),
    fileName: z.string().trim().min(1),
    r2Key: z.string().trim().min(1),
    mime: z.string().trim().min(1),
    sizeBytes: z.number().int().nonnegative(),
    sortOrder: z.number().int(),
  })
  .strict();

// Khoá truy cập của nhóm / bài (D-410). `.optional()`: file backup trước D-410 không có.
// Hash ghi lại nguyên văn, không băm lại — như `passwordHash` của chương.
const backupAccessLockShape = {
  passwordHash: z.string().nullable().optional(),
  availableFrom: z.coerce.date().nullable().optional(),
  availableUntil: z.coerce.date().nullable().optional(),
};

const backupLessonSchema = z
  .object({
    id,
    sectionId: id.nullable(),
    title: z.string().trim().min(1),
    type: z.enum(LESSON_TYPES),
    sortOrder: z.number().int(),
    optional: z.boolean(),
    estimatedMinutes: z.number().int().positive().nullable(),
    videoUrl: httpUrl().nullable(),
    audioUrl: httpUrl().nullable().optional(),
    completionRule: z.enum(COMPLETION_RULES),
    completionThreshold: z.number().int().positive().nullable(),
    completionEnforced: z.boolean(),
    // Tiptap block JSON, READING/ASSIGNMENT lessons only; omitted otherwise.
    content: z.unknown().optional(),
    quiz: backupQuizSchema.nullable().optional(),
    assignment: backupAssignmentSchema.nullable().optional(),
    // `.optional()`: file backup tạo trước D-329 không có khoá này.
    attachments: z.array(backupAttachmentSchema).max(50).optional(),
    discussionFields: discussionFieldsSchema.nullable().optional(),
    ...backupAccessLockShape,
  })
  .strict();

const backupSectionSchema = z
  .object({
    id,
    title: z.string().trim().min(1),
    sortOrder: z.number().int(),
    ...backupAccessLockShape,
  })
  .strict();

const backupModuleSchema = z
  .object({
    id,
    title: z.string().trim().min(1),
    summary: z.string().nullable(),
    sortOrder: z.number().int(),
    // Already-hashed value (or null) — restore writes it back verbatim, never
    // re-hashes, so no plaintext password ever appears in the file.
    passwordHash: z.string().nullable(),
    availableFrom: z.coerce.date().nullable(),
    availableUntil: z.coerce.date().nullable(),
    sections: z.array(backupSectionSchema).max(MAX_SECTIONS_PER_MODULE),
    lessons: z.array(backupLessonSchema).max(MAX_LESSONS_PER_MODULE),
  })
  .strict();

export const courseBackupSchema = z
  .object({
    version: z.literal(BACKUP_VERSION),
    courseId: id,
    courseTitle: z.string(),
    exportedAt: z.string(),
    modules: z.array(backupModuleSchema).max(MAX_MODULES),
    // Tệp cấp khoá học (lessonId = null). Optional vì backup cũ không có.
    courseAttachments: z.array(backupAttachmentSchema).max(50).optional(),
  })
  .strict();

export type CourseBackup = z.infer<typeof courseBackupSchema>;
export type CourseBackupModule = CourseBackup["modules"][number];
export type CourseBackupLesson = CourseBackupModule["lessons"][number];
