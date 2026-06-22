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
