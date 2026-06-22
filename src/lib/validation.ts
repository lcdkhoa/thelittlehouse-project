import { z } from "zod";

/**
 * Input validation schemas (zod) for the content CRUD API.
 *
 * Create schemas require the full payload; update schemas are partial so PATCH
 * can send only changed fields. All write endpoints validate through these so
 * malformed/unsafe input never reaches the database.
 */

const tags = z.array(z.string().trim().min(1)).default([]);

// ─── Learning ─────────────────────────────────────────────────────────────────
const learningCreateShape = {
  title: z.string().trim().min(1, "title is required"),
  excerpt: z.string().trim().min(1, "excerpt is required"),
  coverImage: z.string().trim().min(1, "coverImage is required"),
  slug: z.string().trim().min(1, "slug is required"),
  date: z.string().trim().min(1, "date is required"),
  author: z.string().trim().min(1).optional(),
  tags,
  category: z.string().trim().min(1).optional(),
  featured: z.boolean().default(false),
  readTime: z.number().int().positive().optional(),
  sortOrder: z.number().int().optional(),
};

export const learningCreateSchema = z.object(learningCreateShape);
export const learningUpdateSchema = z.object(learningCreateShape).partial();

export type LearningInput = z.infer<typeof learningCreateSchema>;

// ─── Account ────────────────────────────────────────────────────────────────
// Self-service role election at signup. "admin" is intentionally excluded — it
// is never self-assignable (granted only via seed/admin promotion).
export const selfRoleSchema = z.object({
  role: z.enum(["student", "teacher"]),
});

// ─── Courses (Course → Module → Lesson) ──────────────────────────────────────
const slug = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase, hyphen-separated");

const courseCreateShape = {
  slug,
  title: z.string().trim().min(1, "title is required"),
  excerpt: z.string().trim().min(1, "excerpt is required"),
  description: z.string().trim().min(1).optional(),
  coverImage: z.string().trim().min(1).optional(),
  category: z.string().trim().min(1).optional(),
  tags,
  published: z.boolean().default(false),
  sortOrder: z.number().int().optional(),
};
export const courseCreateSchema = z.object(courseCreateShape);
export const courseUpdateSchema = z.object(courseCreateShape).partial();

// Module write. `courseId` comes from the route, not the body. `password` is
// plaintext (hashed server-side → passwordHash); null clears the gate, undefined
// leaves it unchanged. Dates null = no schedule bound.
// String-literal enums mirroring the Prisma enums (kept in sync by hand). Using
// z.enum rather than z.nativeEnum avoids depending on Prisma's runtime enum
// object, which isn't reliably available in the bundled server runtime.
export const MODULE_KINDS = ["INTRO", "STANDARD", "QUIZ", "RESOURCES"] as const;
export const LESSON_TYPES = ["READING", "VIDEO", "QUIZ", "DISCUSSION"] as const;
export const QUESTION_TYPES = ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE"] as const;

const moduleCreateShape = {
  title: z.string().trim().min(1, "title is required"),
  summary: z.string().trim().min(1).optional(),
  kind: z.enum(MODULE_KINDS).default("STANDARD"),
  sortOrder: z.number().int().optional(),
  password: z.string().min(1).nullable().optional(),
  availableFrom: z.coerce.date().nullable().optional(),
  availableUntil: z.coerce.date().nullable().optional(),
};
export const moduleCreateSchema = z.object(moduleCreateShape);
export const moduleUpdateSchema = z.object(moduleCreateShape).partial();

// Lesson write. `moduleId` comes from the route.
const lessonCreateShape = {
  title: z.string().trim().min(1, "title is required"),
  type: z.enum(LESSON_TYPES).default("READING"),
  sortOrder: z.number().int().optional(),
  optional: z.boolean().default(false),
  estimatedMinutes: z.number().int().positive().optional(),
  videoUrl: z.string().trim().url().nullable().optional(),
};
export const lessonCreateSchema = z.object(lessonCreateShape);
export const lessonUpdateSchema = z.object(lessonCreateShape).partial();

// Lesson reading body (opaque block JSON; block schema lands in Phase 4).
export const lessonContentSchema = z.object({
  content: z.unknown(),
});

// ─── Player: progress + module unlock ────────────────────────────────────────
export const PROGRESS_STATUSES = ["IN_PROGRESS", "COMPLETED"] as const;
export const lessonProgressSchema = z.object({
  status: z.enum(PROGRESS_STATUSES).default("COMPLETED"),
  // Quiz score percentage (0–100); ignored for non-quiz lessons.
  score: z.number().int().min(0).max(100).optional(),
});

export const moduleUnlockSchema = z.object({
  password: z.string().min(1, "password is required"),
});
