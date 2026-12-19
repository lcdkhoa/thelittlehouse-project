import { z } from "zod";
import { isHttpUrl } from "@/utils/http-url";
import { CSS_HEX_COLOR_RE, CSS_POSITION_RE } from "@/utils/css-safe";
import { PATTERN_INTENSITIES } from "@/styles/page-pattern";
import {
  BORDER_WIDTHS,
  BUTTON_SHAPES,
  DENSITIES,
  INPUT_STYLES,
  RADIUS_SCALE_MAX,
  RADIUS_SCALE_MIN,
  SHADOW_STYLES,
  SURFACES,
  TYPE_RATIOS,
} from "@/styles/shape";
import { LEARN_LAYOUTS } from "@/themes/overrides";
import { THEME_IDS } from "@/themes/registry";
import {
  ASSIGNMENT_INPUT_KINDS,
  MAX_ASSIGNMENT_QUESTIONS,
  MAX_CHOICE_OPTIONS,
  MAX_CHOICE_TEXT_CHARS,
  MIN_CHOICE_OPTIONS,
} from "@/lib/assignment-questions";
import { CHART_KINDS } from "@/lib/chart-question";
import { GROUP_CHILD_TYPES } from "@/lib/group-question";
import { duplicateBlankOptions } from "@/lib/fill-blank-question";
import { duplicateRightTexts } from "@/lib/matching-question";
import { duplicateItemTexts } from "@/lib/ordering-question";
import { TRANSCRIPT_MAX_LEN, TRANSCRIPT_REVEALS } from "@/lib/audio-transcript";
import { AUDIO_MAX_PLAYS_LIMIT } from "@/lib/quiz-audio-plays";
import { proctorReportSchema, questionTimesSchema } from "@/lib/quiz-proctor";
import { COURSE_ACCENT_KEYS } from "@/configs/course-accents";
import { ADMIN_AUDIT_ACTIONS, ADMIN_AUDIT_RESOURCES } from "@/configs/admin-audit-actions";
import { DISCOUNT_KINDS, DISCOUNT_TYPES } from "@/lib/status-values";

/**
 * Input validation schemas (zod) for the content CRUD API.
 *
 * Create schemas require the full payload; update schemas are partial so PATCH
 * can send only changed fields. All write endpoints validate through these so
 * malformed/unsafe input never reaches the database.
 */

export const httpUrl = (message?: string) =>
  z
    .string()
    .trim()
    .url(message)
    .refine(isHttpUrl, message ?? "URL must be http or https");

const tags = z.array(z.string().trim().min(1)).default([]);

/**
 * Bỏ mọi `.default()` ở tầng ngoài của một shape trước khi `.partial()`.
 *
 * BẪY của zod: `.partial()` **không** gỡ default — một field `.default(x)` vắng
 * mặt trong payload vẫn được zod bơm `x` vào kết quả parse. Với schema PATCH thì
 * đó là ghi đè âm thầm: một PATCH chỉ đổi `title` cũng kéo theo
 * `visibility: "DRAFT"` (gỡ xuất bản khóa học), `tags: []`, `outcomes: []`.
 * Route truyền thẳng data vào `prisma.*.update`, nên default = dữ liệu bị xoá.
 *
 * Dùng cho MỌI update schema dựng từ một create shape có `.default()`.
 */
type StripDefault<T> = T extends z.ZodDefault<infer Inner> ? Inner : T;
type StripDefaults<S extends z.ZodRawShape> = { [K in keyof S]: StripDefault<S[K]> };
function withoutDefaults<S extends z.ZodRawShape>(shape: S): StripDefaults<S> {
  return Object.fromEntries(
    Object.entries(shape).map(([key, schema]) => [
      key,
      schema instanceof z.ZodDefault ? schema.removeDefault() : schema,
    ]),
  ) as StripDefaults<S>;
}

// Theme 2.0 personal shape & layout patch (D-505). All fields optional; unknown keys stripped.
const literalUnion = <T extends readonly [number, number, ...number[]]>(values: T) =>
  z.union(
    values.map((v) => z.literal(v)) as unknown as [
      z.ZodLiteral<T[number]>,
      z.ZodLiteral<T[number]>,
      ...z.ZodLiteral<T[number]>[],
    ],
  );

export const shapePatchSchema = z.object({
  radiusScale: z.number().finite().min(RADIUS_SCALE_MIN).max(RADIUS_SCALE_MAX).optional(),
  buttonShape: z.enum(BUTTON_SHAPES).optional(),
  inputStyle: z.enum(INPUT_STYLES).optional(),
  borderWidth: literalUnion(BORDER_WIDTHS).optional(),
  shadowStyle: z.enum(SHADOW_STYLES).optional(),
  surface: z.enum(SURFACES).optional(),
  density: z.enum(DENSITIES).optional(),
  typeRatio: literalUnion(TYPE_RATIOS).optional(),
});

export const themeOverridesSchema = shapePatchSchema.extend({
  learnLayout: z.enum(LEARN_LAYOUTS).optional(),
});

// Theme skin preference (D-181). `null` clears it (revert to host default) and
// is never gated; a non-null value must be a known theme id.
// Cả hai trường đều OPTIONAL (PATCH bán phần) nhưng KHÔNG trường nào có
// `.default()`: một default ở đây sẽ khiến PATCH chỉ đổi theme âm thầm ghi đè độ
// đậm hoa văn về mặc định (đúng bẫy D-279/280 — `.partial()` vẫn giữ `.default()`).
// `.refine` chặn body rỗng, nếu không route sẽ báo 200 mà không ghi gì.
export const updateThemeSchema = z
  .object({
    themePreset: z.union([z.enum(THEME_IDS as [string, ...string[]]), z.null()]).optional(),
    patternIntensity: z.enum(PATTERN_INTENSITIES as unknown as [string, ...string[]]).optional(),
    themeOverrides: z.union([themeOverridesSchema, z.null()]).optional(),
  })
  .refine(
    (v) =>
      v.themePreset !== undefined ||
      v.patternIntensity !== undefined ||
      v.themeOverrides !== undefined,
    { message: "errors.validation" },
  );

// ─── Account ────────────────────────────────────────────────────────────────
// Self-service role election at signup. "admin" is intentionally excluded — it
// is never self-assignable (granted only via seed/admin promotion).
export const selfRoleSchema = z.object({
  role: z.enum(["student", "teacher"]),
  acceptTerms: z.boolean().optional(),
});

// Self-service profile update (PATCH /api/account/profile). All fields optional.
// Messages are i18n KEYS (D-317): handleApiError flattens them into `fields`,
// and the client resolves each through `resolveFieldError` onto the matching
// input. Leaving zod's English defaults here would paint the field with
// "Too small: expected string to have >=1 characters".
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1, "errors.field.required").max(120, "errors.field.nameTooLong"),
    phone: z.string().trim().max(20, "errors.field.profilePhoneTooLong").nullable(),
    dateOfBirth: z.coerce.date("errors.field.profileDateInvalid").nullable(),
    gender: z.enum(["male", "female", "other"], "errors.field.profileGenderInvalid").nullable(),
    image: httpUrl("errors.field.profileImageInvalid").nullable(),
  })
  .partial();

// Self-service password change (POST /api/account/password).
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "errors.field.required").max(128, "errors.field.passwordMax"),
  newPassword: z.string().min(8, "errors.field.passwordMin").max(128, "errors.field.passwordMax"),
});

// ─── Courses (Course → Module → Lesson) ──────────────────────────────────────
/**
 * Slug khoá học KHÔNG được trùng một segment TĨNH dưới `/courses/*`: Next.js ưu
 * tiên segment tĩnh hơn `[slug]`, nên một khoá học tên `category` sẽ vĩnh viễn
 * không mở được ở `/courses/category`. Thêm route tĩnh mới dưới `/courses` ⇒
 * thêm tên của nó vào đây, nếu không cái bẫy quay lại im lặng.
 */
export const RESERVED_COURSE_SLUGS = ["category", "level"] as const;

const slug = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase, hyphen-separated")
  .refine((v) => !(RESERVED_COURSE_SLUGS as readonly string[]).includes(v), {
    message: "errors.field.slugReserved",
  });

// Course visibility (mirrors the Prisma Visibility enum; z.enum per D-15).
export const VISIBILITY = ["DRAFT", "PRIVATE", "PUBLIC"] as const;

// Course level / target audience (mirrors the Prisma CourseLevel enum). See D-96.
export const COURSE_LEVELS = [
  "TIEU_HOC",
  "THCS",
  "THPT",
  "DAI_HOC",
  "NGUOI_DI_LAM",
  "MOI_CAP",
] as const;

const courseCreateShape = {
  slug,
  title: z.string().trim().min(1, "title is required"),
  excerpt: z.string().trim().min(1, "excerpt is required"),
  description: z.string().trim().min(1).optional(),
  coverImage: httpUrl().nullable().optional(),
  coverPosition: z
    .string()
    .trim()
    .regex(CSS_POSITION_RE, "invalid cover position")
    .nullable()
    .optional(),
  // Subject classification (lĩnh vực) — FK to a Category; null clears it. See D-96.
  categoryId: z.string().trim().min(1).nullable().optional(),
  // Level / target audience (cấp học) — orthogonal axis to categoryId.
  level: z.enum(COURSE_LEVELS).default("MOI_CAP"),
  tags,
  visibility: z.enum(VISIBILITY).default("DRAFT"),
  sortOrder: z.number().int().optional(),
  // Per-course brand accent (whitelist only — see src/configs/course-accents.ts).
  // Setting a non-null value is plan-gated (customize_appearance); null clears.
  accentKey: z.enum(COURSE_ACCENT_KEYS).nullable().optional(),
  // Player content background (D-152 umbrella). Course-level since 2026-07-28:
  // owner-only in the PATCH route, and setting a non-"none" type is plan-gated
  // (customize_appearance). Going back to "none" is always free.
  bgType: z.enum(["none", "color", "image"]).optional(),
  bgColor: z.string().trim().regex(CSS_HEX_COLOR_RE, "must be a hex color").nullable().optional(),
  bgImage: httpUrl().nullable().optional(),
  // "Bạn sẽ học được gì" bullets on the overview page (D-147); empty = hidden.
  outcomes: z.array(z.string().trim().min(1).max(300)).max(12).default([]),
  // Series membership (D-147). Owner-only in the PATCH route; null unassigns.
  seriesId: z.string().trim().min(1).nullable().optional(),
  seriesOrder: z.number().int().min(0).optional(),
};
export const courseCreateSchema = z.object(courseCreateShape);
// PATCH: chỉ những field thực sự gửi lên mới được ghi — xem `withoutDefaults`.
export const courseUpdateSchema = z.object(withoutDefaults(courseCreateShape)).partial();

// Create a course series (chuyên đề, D-147). Slug is generated server-side
// from the title; the caller becomes the owner.
export const seriesCreateSchema = z.object({
  title: z.string().trim().min(1, "title is required").max(160),
  excerpt: z.string().trim().min(1).max(500).optional(),
});

// Invite a learner (by email) to a PRIVATE course. courseId comes from the route.
export const courseInviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("a valid email is required"),
});

// ─── Lớp học (Class, pha 2) ─────────────────────────────────────────────────
export const SCHEDULE_ANCHORS = ["CLASS_START", "ENROLLMENT"] as const;

export const classCreateSchema = z.object({
  title: z.string().trim().min(1, "title is required").max(120),
  note: z.string().trim().max(2000).nullable().optional(),
  startsAt: z.coerce.date().nullable().optional(),
  endsAt: z.coerce.date().nullable().optional(),
  anchor: z.enum(SCHEDULE_ANCHORS).optional(),
});

// PATCH: chỉ field thực sự gửi lên mới được ghi. KHÔNG có `status` ở đây — kết
// thúc lớp đi qua `classEndSchema` vì nó kéo theo chuyển ghi danh + đóng lịch sử.
export const classUpdateSchema = classCreateSchema.partial();

export const classEndSchema = z.object({
  status: z.literal("ENDED"),
  mode: z.enum(["review", "remove"]).default("review"),
});

// Mã học sinh theo lớp (spec 2026-11-20): một lô gán/bỏ mã, tất cả hoặc không.
// `code: null` = bỏ mã. Luật định dạng mã nằm ở `src/lib/student-code.ts`
// (`checkBatch`), zod chỉ chặn hình dạng và kích thước.
export const studentCodesPutSchema = z.object({
  assignments: z
    .array(
      z.object({
        userId: z.string().min(1),
        code: z.string().max(40).nullable(),
        expected: z.string().max(40).nullable(),
      }),
    )
    .min(1)
    .max(500),
});

// Nhận học viên vào lớp: userIds (từ panel "Học tự do") và/hoặc emails (ô nhập).
// Phải có ít nhất một trong hai, và tổng không quá 200 mỗi lượt.
export const classMembersSchema = z
  .object({
    userIds: z.array(z.string().min(1)).max(200).optional(),
    emails: z.array(z.string().trim().toLowerCase().email()).max(200).optional(),
    // Explicit move from another ACTIVE MANAGED class of the same course (P3-8).
    transfer: z.boolean().optional(),
  })
  .refine((v) => (v.userIds?.length ?? 0) + (v.emails?.length ?? 0) > 0, {
    message: "userIds or emails is required",
  });

export const classResetProgressSchema = z.object({
  userId: z.string().min(1),
});

export const classInviteCreateSchema = z.object({
  emails: z.array(z.string().trim().toLowerCase().email()).min(1).max(200),
});

// Per-class schedule (phase 3, part 2). Messages are i18n keys.
const OVERRIDE_MODES = ["inherit", "none", "set"] as const;
const overrideDate = z.coerce.date().nullable().optional();

const classOverrideWindowSchema = z
  .object({
    mode: z.enum(OVERRIDE_MODES),
    availableFrom: overrideDate,
    availableUntil: overrideDate,
  })
  .superRefine((v, ctx) => {
    if (v.mode !== "set") return;
    if (v.availableFrom == null && v.availableUntil == null) {
      ctx.addIssue({
        code: "custom",
        message: "teach.class.schedule.windowEmpty",
        path: ["availableFrom"],
      });
    }
    if (v.availableFrom != null && v.availableUntil != null && v.availableFrom > v.availableUntil) {
      ctx.addIssue({
        code: "custom",
        message: "teach.module.scheduleWindowInvalid",
        path: ["availableUntil"],
      });
    }
  });

const classOverrideDueSchema = z
  .object({ mode: z.enum(OVERRIDE_MODES), dueAt: overrideDate })
  .superRefine((v, ctx) => {
    if (v.mode === "set" && v.dueAt == null) {
      ctx.addIssue({ code: "custom", message: "teach.class.schedule.dueEmpty", path: ["dueAt"] });
    }
  });

const classOverridePasswordSchema = z
  .object({
    mode: z.enum(OVERRIDE_MODES),
    password: z.string().max(200).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.mode === "set" && !v.password) {
      ctx.addIssue({
        code: "custom",
        message: "teach.class.schedule.passwordEmpty",
        path: ["password"],
      });
    }
  });

export const classOverrideSchema = z
  .object({
    window: classOverrideWindowSchema.optional(),
    due: classOverrideDueSchema.optional(),
    password: classOverridePasswordSchema.optional(),
  })
  .refine((v) => v.window || v.due || v.password, { message: "errors.validation" });

export const classScheduleShiftSchema = z.object({
  days: z
    .number()
    .int("teach.class.schedule.shiftInvalid")
    .min(-365, "teach.class.schedule.shiftInvalid")
    .max(365, "teach.class.schedule.shiftInvalid")
    .refine((d) => d !== 0, "teach.class.schedule.shiftInvalid"),
});

// Cấp thêm ghế (§3.6) — NGOẠI LỆ của admin, KHÔNG phải giá trị gói: không vào
// FEATURE_REGISTRY, không vào Plan/PlanFeature, không lên /admin/plans.
// `days` BẮT BUỘC: không có giá trị vĩnh viễn, đúng lý do D-184 tồn tại.
// `seats` là GÁN TUYỆT ĐỐI (0 = thu hồi), không cộng dồn — cộng dồn thì không có
// cách nào rút lại.
export const adminGrantSeatsSchema = z.object({
  // Both bounds carry i18n keys: the inputs are `type="number"` with no `max`
  // attribute, so the ceilings are reachable and would otherwise surface zod's
  // raw English (which `resolveFieldError` degrades to "Invalid data.").
  seats: z
    .number()
    .int("errors.field.invalidNumber")
    .min(0, "errors.field.seatsRange")
    .max(10000, "errors.field.seatsRange"),
  days: z
    .number()
    .int("errors.field.invalidNumber")
    .min(1, "errors.field.daysRange")
    .max(3650, "errors.field.daysRange"),
  reason: z
    .string()
    .trim()
    .min(1, "errors.field.seatReasonRequired")
    .max(500, "errors.field.reasonTooLong"),
});

// Module write. `courseId` comes from the route, not the body. `password` is
// plaintext (hashed server-side → passwordHash); null clears the gate, undefined
// leaves it unchanged. Dates null = no schedule bound.
// String-literal enums mirroring the Prisma enums (kept in sync by hand). Using
// z.enum rather than z.nativeEnum avoids depending on Prisma's runtime enum
// object, which isn't reliably available in the bundled server runtime.
export const LESSON_TYPES = [
  "READING",
  "VIDEO",
  "AUDIO",
  "QUIZ",
  "DISCUSSION",
  "ASSIGNMENT",
] as const;
/**
 * Nguồn DUY NHẤT cho "có những loại bài học nào". Mọi bảng tra theo loại bài phải
 * khoá theo union này (`Record<LessonType, …>`) để thêm một loại vào danh sách
 * trên là **lỗi biên dịch** ở bảng chưa được dạy loại mới — thay vì im lặng rơi
 * vào nhánh `default` (D-282). Trước đây union này nằm trong một component UI
 * (`components/ModernLessonTypeIcon`) nên lib thuần/server không dùng được.
 */
export type LessonType = (typeof LESSON_TYPES)[number];
/** Loại bài học có "thân bài" — block JSON của Tiptap lưu trong R2 tại
 *  `courses/<courseId>/lessons/<lessonId>.json` (src/utils/lesson-content.ts).
 *    - READING     → nội dung bài đọc (thân bài LÀ bài học)
 *    - ASSIGNMENT  → đề bài / hướng dẫn, hiện trên form nộp bài
 *    - DISCUSSION  → đề dẫn, hiện trên khung chat
 *    - VIDEO/AUDIO → hướng dẫn thực hiện, hiện trên trình phát
 *  Tầng lưu trữ và API `/api/lessons/[id]/content` vốn không phân biệt loại bài;
 *  danh sách này là nơi DUY NHẤT quyết định loại nào được soạn/hiển thị/sao lưu
 *  thân bài. Thêm loại mới vào đây là đủ — đừng chép điều kiện ra chỗ khác. */
export const LESSON_TYPES_WITH_BODY = [
  "READING",
  "ASSIGNMENT",
  "DISCUSSION",
  "VIDEO",
  "AUDIO",
] as const;
export function lessonTypeHasBody(type: string): boolean {
  return (LESSON_TYPES_WITH_BODY as readonly string[]).includes(type);
}
export const QUESTION_TYPES = [
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "TRUE_FALSE",
  "FILL_BLANK",
  "MATCHING",
  "CHART",
  "CLASSIFICATION",
  "ORDERING",
  "GROUP",
] as const;
/**
 * The single source of truth for "what kinds of question exist". Every per-type
 * table in the authoring stack is keyed by this union (`QUESTION_TYPE_SPECS`,
 * `QUESTION_TYPE_META`, `QUESTION_TYPE_GROUP_DEFS`), so adding an entry above
 * turns every table that has not been taught the new type into a COMPILE ERROR
 * instead of a question that silently refuses to save (D-281).
 */
export type QuestionType = (typeof QUESTION_TYPES)[number];
/** Narrow an untrusted wire/user string to a known type; unknown ⇒ SINGLE_CHOICE. */
export function toQuestionType(value: string): QuestionType {
  return (QUESTION_TYPES as readonly string[]).includes(value)
    ? (value as QuestionType)
    : "SINGLE_CHOICE";
}
// How a lesson is marked complete. See `src/lib/lesson-completion.ts` for which
// rules apply to which lesson type + per-rule defaults.
export const COMPLETION_RULES = [
  "MANUAL", // mark-complete button
  "SCROLL_END", // reading: scrolled to the end
  "MIN_TIME", // reading: dwelled for completionThreshold seconds
  "WATCH_END", // video: watched completionThreshold % of the runtime
  "PASS_QUIZ", // quiz / in-video questions: passed the graded quiz
  "SUBMIT_ASSIGNMENT", // assignment: a submission exists (grading doesn't gate)
] as const;

// Ba trường khoá truy cập dùng chung cho chương / nhóm / bài (D-410).
// `password`: undefined = giữ nguyên, null = gỡ, chuỗi = đặt mới.
const accessLockShape = {
  password: z.string().min(1).nullable().optional(),
  availableFrom: z.coerce.date().nullable().optional(),
  availableUntil: z.coerce.date().nullable().optional(),
};

const moduleCreateShape = {
  title: z.string().trim().min(1, "title is required"),
  summary: z.string().trim().min(1).optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  ...accessLockShape,
};
// Reject an inverted schedule window (from > until): an owner bypasses module
// gating, so an inverted window silently locks the module for every student
// forever, invisible to the owner (BUG #2). Only checked when BOTH bounds are
// present (non-null) — a single-sided window is fine.
const moduleWindowRefine = (data: { availableFrom?: Date | null; availableUntil?: Date | null }) =>
  !(data.availableFrom != null && data.availableUntil != null) ||
  data.availableFrom <= data.availableUntil;
const moduleWindowRefineOpts = {
  message: "availableFrom must be on or before availableUntil",
  path: ["availableUntil"],
};
export const moduleCreateSchema = z
  .object(moduleCreateShape)
  .refine(moduleWindowRefine, moduleWindowRefineOpts);
export const moduleUpdateSchema = z
  .object(moduleCreateShape)
  .partial()
  .refine(moduleWindowRefine, moduleWindowRefineOpts);

// Section (sub-module). `moduleId` comes from the route. Khoá truy cập: D-410.
const sectionCreateShape = {
  title: z.string().trim().min(1, "title is required"),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  ...accessLockShape,
};
export const sectionCreateSchema = z
  .object(sectionCreateShape)
  .refine(moduleWindowRefine, moduleWindowRefineOpts);
export const sectionUpdateSchema = z
  .object(sectionCreateShape)
  .partial()
  .refine(moduleWindowRefine, moduleWindowRefineOpts);

// Lesson write. `moduleId` comes from the route.
const lessonCreateShape = {
  title: z.string().trim().min(1, "title is required"),
  type: z.enum(LESSON_TYPES).default("READING"),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  optional: z.boolean().default(false),
  estimatedMinutes: z.number().int().positive().nullable().optional(),
  videoUrl: httpUrl().nullable().optional(),
  // Bunny Stream video GUID for uploaded VIDEO lessons (D-193).
  bunnyVideoId: z.string().trim().min(1).max(200).nullable().optional(),
  // AUDIO lessons: R2 public URL (uploaded) or external direct-file URL (D-192).
  audioUrl: httpUrl().nullable().optional(),
  // Sub-module this lesson belongs to (null = ungrouped). Comes from the body.
  sectionId: z.string().min(1).nullable().optional(),
  // Completion criteria (see COMPLETION_RULES). threshold null = per-rule default.
  completionRule: z.enum(COMPLETION_RULES).optional(),
  completionThreshold: z.number().int().positive().nullable().optional(),
  completionEnforced: z.boolean().optional(),
};
export const lessonCreateSchema = z.object(lessonCreateShape);
// PATCH: `type`/`optional` carry create defaults — see `withoutDefaults`. Left
// in, a title-only PATCH rewrote `type` to READING and turned a VIDEO lesson
// into a reading one. Khoá truy cập chỉ có ở PATCH (form tạo bài không có ô này).
// Ô của bài thảo luận có ô (spec 2026-11-23 §7). Tối đa 8; id duy nhất.
export const discussionFieldsSchema = z
  .array(
    z.object({
      id: z.string().trim().min(1).max(40),
      label: z.string().trim().min(1).max(100),
      kind: z.enum(["TEXT", "NUMBER"]),
    }),
  )
  .max(8)
  .refine((fs) => new Set(fs.map((f) => f.id)).size === fs.length, {
    message: "duplicate field id",
  })
  .refine(
    (fs) => new Set(fs.map((f) => f.label.trim().toLocaleLowerCase("vi"))).size === fs.length,
    { message: "errors.discussionFields.duplicateLabel" },
  );
export const lessonUpdateSchema = z
  .object({
    ...withoutDefaults(lessonCreateShape),
    ...accessLockShape,
    discussionFields: discussionFieldsSchema.nullable().optional(),
  })
  .partial()
  .refine(moduleWindowRefine, moduleWindowRefineOpts);

// Lesson reading body: the ProseMirror doc root (D-455 F3). `passthrough` keeps every other key on the
// doc, so nodes the editor adds later still save.
export const lessonContentSchema = z.object({
  content: z
    .object({
      type: z.literal("doc"),
      content: z.array(z.unknown()).optional(),
    })
    .passthrough(),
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

// ─── Player: per-course viewing settings ──────────────────────────────────────
// All optional → PUT can send only changed fields; server merges with defaults.
// Reading prefs only — the content background is a COURSE property (see
// courseCreateShape), never a learner preference.
export const courseSettingSchema = z.object({
  fontScale: z.number().int().min(80).max(160).optional(),
  contentWidth: z.enum(["narrow", "comfortable", "wide"]).optional(),
  focusMode: z.boolean().optional(),
  hideWidgets: z.boolean().optional(),
});

// ─── Quiz ─────────────────────────────────────────────────────────────────────
// A quiz is saved whole (replace-all): the questions + options for a lesson are
// validated together and written in one transaction.
// Type-specific payload for the non-choice question types.
//   FILL_BLANK → blanks: one entry per blank, each with its accepted answers.
//   MATCHING   → pairs: left/right items; matchPartial = per-pair partial credit.
// ── Media attachments on quiz questions & answers (quiz_media, D-140) ──
// A prompt/answer may carry one image or one video. Flat mediaUrl + mediaKind
// mirror the DB columns; both must be set together (enforced by mediaRefine).
// mediaUrl = Cloudinary image OR YouTube/Vimeo/direct video URL.
export const MEDIA_KINDS = ["IMAGE", "VIDEO", "AUDIO"] as const;
// Exported for reuse by course-backup-schema.ts (question/option media fields).
export const mediaFields = {
  mediaUrl: httpUrl().max(2048).nullable().optional(),
  mediaKind: z.enum(MEDIA_KINDS).nullable().optional(),
};
const mediaRefine = (
  v: { mediaUrl?: string | null; mediaKind?: string | null },
  ctx: z.RefinementCtx,
) => {
  if (!!v.mediaUrl !== !!v.mediaKind)
    ctx.addIssue({
      code: "custom",
      message: "mediaUrl and mediaKind must be set together",
      path: ["mediaUrl"],
    });
};
// Media on a matching pair item lives inside JSON `data`, so it's an object
// (both-or-neither enforced by the shape) rather than the flat DB columns.
const pairMediaSchema = z
  .object({ url: httpUrl().max(2048), kind: z.enum(MEDIA_KINDS) })
  .nullable()
  .optional();

// Shared answer-option schema (choice + true/false), reused by quizzes + bank.
// Only top-level quiz options carry an optional `id` for PUT diff-update (D-488);
// GROUP children (inline JSON) and bank questions strip `id`.
const quizOptionBaseSchema = z.object({
  text: z.string().trim().min(1),
  isCorrect: z.boolean().default(false),
  ...mediaFields,
});
const bankOrChildOptionSchema = quizOptionBaseSchema.superRefine(mediaRefine);
const quizOptionSchema = quizOptionBaseSchema
  .extend({ id: z.string().trim().min(1).max(64).optional() })
  .superRefine(mediaRefine);

// ── CHART (interactive chart question, D-141) ──
// Whole config lives in data.chart: kind + graded tasks + grading config + the
// answer key (correct series). Kind-specific structure rules are enforced in
// the superRefine below. See src/lib/chart-question.ts for the runtime types.
const chartSeriesSchema = z.object({
  label: z.string().trim().min(1),
  values: z.array(z.number().min(0).max(100000)).min(1),
});
const chartDataSchema = z
  .object({
    kind: z.enum(CHART_KINDS),
    title: z.string().trim().max(200).optional(),
    tasks: z.object({ values: z.boolean(), labels: z.boolean() }),
    tolerance: z.number().min(0).max(20).default(2),
    partialCredit: z.boolean().default(true),
    step: z.number().positive().max(50).default(1),
    series: z.array(chartSeriesSchema).min(1).max(12),
    xLabels: z.array(z.string().trim().min(1)).max(12).optional(),
    axis: z
      .object({ max: z.number().positive().max(100000), unit: z.string().trim().max(10) })
      .optional(),
    distractors: z.array(z.string().trim().min(1)).max(12).default([]),
    initial: z.enum(["equal", "zero"]).default("equal"),
  })
  .superRefine((c, ctx) => {
    const issue = (message: string, path: (string | number)[]) =>
      ctx.addIssue({ code: "custom", message, path });
    if (!c.tasks.values && !c.tasks.labels) issue("at least one task must be enabled", ["tasks"]);

    const sums100 = (n: number) => Math.abs(n - 100) < 1e-6;
    if (c.kind === "PIE") {
      if (c.series.length < 2) issue("PIE needs at least 2 series", ["series"]);
      if (!c.series.every((s) => s.values.length === 1))
        issue("PIE series carry exactly 1 value", ["series"]);
      if (!sums100(c.series.reduce((t, s) => t + (s.values[0] ?? 0), 0)))
        issue("PIE values must sum to 100", ["series"]);
    } else if (c.kind === "BAR") {
      const max = c.axis?.max ?? 100;
      if (!c.series.every((s) => s.values.length === 1))
        issue("BAR series carry exactly 1 value", ["series"]);
      if (!c.series.every((s) => (s.values[0] ?? 0) <= max))
        issue("BAR values must be within axis.max", ["series"]);
    } else if (c.kind === "AREA") {
      const nx = c.xLabels?.length ?? 0;
      if (c.series.length < 2) issue("AREA needs at least 2 series", ["series"]);
      if (nx < 2) issue("AREA needs at least 2 xLabels", ["xLabels"]);
      if (!c.series.every((s) => s.values.length === nx))
        issue("each AREA series needs one value per xLabel", ["series"]);
      else
        for (let j = 0; j < nx; j++) {
          if (!sums100(c.series.reduce((t, s) => t + (s.values[j] ?? 0), 0))) {
            issue(`AREA column ${j + 1} must sum to 100`, ["series"]);
            break;
          }
        }
    }

    // Labels must be unique across series[].label ∪ distractors (they become
    // the chip tray; a duplicate would make label grading ambiguous).
    const all = [...c.series.map((s) => s.label), ...c.distractors].map((s) =>
      s.trim().toLowerCase(),
    );
    if (new Set(all).size !== all.length)
      issue("labels must be unique across series and distractors", ["distractors"]);
  });

// Extracted field schemas (reused by the top-level question `data` and by GROUP
// children so the two never drift).
// FILL_BLANK: `distractors` are WRONG answers offered beside the correct one, so
// the blank renders as a dropdown instead of a typed input (D-253). Per blank —
// each gap has its own list. Absent/empty ⇒ typed input, as before.
const blanksField = z.array(
  z.object({
    accept: z.array(z.string().trim().min(1)).min(1),
    distractors: z.array(z.string().trim().min(1)).max(12).optional(),
  }),
);
// Per-gap credit for FILL_BLANK (D-253). Absent ⇒ all-or-nothing, i.e. every
// stored question keeps the score it had.
const blankPartialField = z.boolean();
const pairsField = z.array(
  z.object({
    left: z.string().trim().min(1),
    right: z.string().trim().min(1),
    leftMedia: pairMediaSchema,
    rightMedia: pairMediaSchema,
  }),
);
// Đáp án dư (distractor) cho MATCHING: nhiều đáp án hơn số cặp (D-249). Chỉ text —
// media chỉ tồn tại trên cột phải của một cặp.
const extraRightsField = z.array(z.string().trim().min(1)).max(20);
const matchStyleField = z.enum(["connect", "dropdown"]);
// How many times a learner may start playing this question's audio (D-250).
// 0/absent = unlimited. Valid on EVERY question type — a choice question with an
// audio prompt is the main use case — so it lives beside the per-type payloads
// rather than inside one type's branch.
const audioMaxPlaysField = z.number().int().min(0).max(AUDIO_MAX_PLAYS_LIMIT);
// Transcript of a question's audio prompt (D-251). Free on every plan. The text
// normally lives on the MediaAsset; this is the per-usage override. `reveal`
// defaults to after_submit at READ time (resolveReveal) rather than here, so an
// omitted key and an old question behave identically.
const audioTranscriptField = z.string().trim().max(TRANSCRIPT_MAX_LEN);
const audioTranscriptRevealField = z.enum(TRANSCRIPT_REVEALS);

/**
 * Rule dùng chung cho cả 3 nhánh refine của MATCHING (question / GROUP child /
 * restore): đáp án dư không được trùng nội dung với đáp án đúng hay với nhau —
 * vì đáp án khớp theo TEXT, trùng nghĩa là distractor thành đáp án đúng (D-249).
 */
function refineExtraRights(
  data: { pairs?: { right: string }[]; extraRights?: string[] } | undefined,
  ctx: z.RefinementCtx,
) {
  const dupes = duplicateRightTexts(data?.pairs ?? [], data?.extraRights);
  if (dupes.length)
    ctx.addIssue({
      code: "custom",
      message: `duplicate answer text (trùng đáp án): ${dupes.join(", ")}`,
      path: ["data", "extraRights"],
    });
}

/**
 * Rule shared by all three FILL_BLANK refine branches (question / GROUP child /
 * bank-restore): a distractor may not duplicate an accepted answer or another
 * distractor of the same blank — options are matched by TEXT, so a duplicate would
 * turn a distractor into a correct answer (D-253).
 */
function refineBlankDistractors(
  data: { blanks?: { accept: string[]; distractors?: string[] }[] } | undefined,
  ctx: z.RefinementCtx,
) {
  (data?.blanks ?? []).forEach((blank, i) => {
    const dupes = duplicateBlankOptions(blank);
    if (dupes.length)
      ctx.addIssue({
        code: "custom",
        message: `duplicate answer text (trùng đáp án): ${dupes.join(", ")}`,
        path: ["data", "blanks", i, "distractors"],
      });
  });
}

// ── CLASSIFICATION (drag-and-drop into bins, D-175) ──
// Whole config lives in data.classification: categories + cards + the answer key
// (each card's categoryId). See src/lib/classification-question.ts for the types.
const classificationDataSchema = z
  .object({
    categories: z
      .array(z.object({ id: z.string().min(1), label: z.string().trim().min(1) }))
      .min(2)
      .max(12),
    cards: z
      .array(
        z
          .object({
            id: z.string().min(1),
            text: z.string().trim().min(1).optional(),
            categoryId: z.string().min(1),
            ...mediaFields,
          })
          .superRefine(mediaRefine),
      )
      .min(1)
      .max(60),
    partialCredit: z.boolean().default(true),
  })
  .superRefine((c, ctx) => {
    const issue = (message: string, path: (string | number)[]) =>
      ctx.addIssue({ code: "custom", message, path });
    const catIds = c.categories.map((x) => x.id);
    if (new Set(catIds).size !== catIds.length)
      issue("category ids must be unique", ["categories"]);
    const cardIds = c.cards.map((x) => x.id);
    if (new Set(cardIds).size !== cardIds.length) issue("card ids must be unique", ["cards"]);
    const known = new Set(catIds);
    c.cards.forEach((card, i) => {
      if (!known.has(card.categoryId))
        issue("card references an unknown category", ["cards", i, "categoryId"]);
      if (!card.text && !card.mediaUrl) issue("card needs text or media", ["cards", i]);
    });
  });

// ── ORDERING (drag sentences into the correct sequence, D-254) ──
// Whole config lives in data.ordering: the sentences IN CORRECT ORDER + the partial-credit
// flag. See src/lib/ordering-question.ts. Grading compares by TEXT at the slot index, so two
// items may never share a text — hence the duplicate check, which is strict here (unlike
// MATCHING's, which spares legacy rows: this type has none).
const orderingDataSchema = z
  .object({
    items: z.array(z.string().trim().min(1)).min(2).max(20),
    partialCredit: z.boolean().default(true),
  })
  .superRefine((o, ctx) => {
    const dupes = duplicateItemTexts(o.items);
    if (dupes.length)
      ctx.addIssue({
        code: "custom",
        message: `duplicate item text: ${dupes.join(", ")}`,
        path: ["items"],
      });
  });

// The prompt must mark each blank with <1>..<n>, each exactly once.
function fillBlankMarkersOk(prompt: string, n: number): boolean {
  const nums = [...prompt.matchAll(/<(\d+)>/g)].map((m) => Number(m[1]));
  const sorted = [...nums].sort((a, b) => a - b);
  return nums.length === n && sorted.every((v, i) => v === i + 1);
}

// ── GROUP (composite: shared stimulus + heterogeneous children, D-175) ──
// Each child is a leaf question of another type; its options live inline in JSON
// (not the QuestionOption table). See src/lib/group-question.ts for the types.
const leafChildSchema = z
  .object({
    id: z.string().min(1),
    type: z.enum(GROUP_CHILD_TYPES),
    prompt: z.string().trim().min(1, "prompt is required"),
    points: z.number().int().positive().default(1),
    explanation: z.string().trim().min(1).optional(),
    options: z.array(bankOrChildOptionSchema).default([]),
    data: z
      .object({
        blanks: blanksField.optional(),
        blankPartial: blankPartialField.optional(),
        pairs: pairsField.optional(),
        matchPartial: z.boolean().optional(),
        extraRights: extraRightsField.optional(),
        matchStyle: matchStyleField.optional(),
        audioMaxPlays: audioMaxPlaysField.optional(),
        audioTranscript: audioTranscriptField.optional(),
        audioTranscriptReveal: audioTranscriptRevealField.optional(),
        classification: classificationDataSchema.optional(),
        ordering: orderingDataSchema.optional(),
      })
      .optional(),
  })
  .superRefine((child, ctx) => {
    if (child.type === "FILL_BLANK") {
      if (!child.data?.blanks || child.data.blanks.length < 1)
        ctx.addIssue({
          code: "custom",
          message: "at least 1 blank required",
          path: ["data", "blanks"],
        });
      else if (!fillBlankMarkersOk(child.prompt, child.data.blanks.length))
        ctx.addIssue({
          code: "custom",
          message: "prompt must contain markers <1>..<n> matching the blanks, each once",
          path: ["prompt"],
        });
      refineBlankDistractors(child.data, ctx);
    } else if (child.type === "MATCHING") {
      if (!child.data?.pairs || child.data.pairs.length < 2)
        ctx.addIssue({
          code: "custom",
          message: "at least 2 pairs required",
          path: ["data", "pairs"],
        });
      refineExtraRights(child.data, ctx);
    } else if (child.type === "CLASSIFICATION") {
      if (!child.data?.classification)
        ctx.addIssue({
          code: "custom",
          message: "classification config required",
          path: ["data", "classification"],
        });
    } else if (child.type === "ORDERING") {
      // Must sit BEFORE the `options.length < 2` fallback below: an ORDERING child carries
      // no options, so falling through would report a bogus "needs 2 options" error.
      if (!child.data?.ordering)
        ctx.addIssue({
          code: "custom",
          message: "ordering config required",
          path: ["data", "ordering"],
        });
    } else if (child.options.length < 2) {
      ctx.addIssue({ code: "custom", message: "at least 2 options required", path: ["options"] });
    }
  });
const groupDataSchema = z.object({
  stimulus: z.string().trim().min(1).max(20000).optional(),
  children: z.array(leafChildSchema).min(1, "at least 1 sub-exercise required").max(20),
});

// Exported so course-backup-schema.ts can validate a question's `data` payload
// on restore without duplicating the blanks/pairs/chart shape here.
export const questionDataSchema = z
  .object({
    blanks: blanksField.optional(),
    blankPartial: blankPartialField.optional(),
    pairs: pairsField.optional(),
    matchPartial: z.boolean().optional(),
    extraRights: extraRightsField.optional(),
    matchStyle: matchStyleField.optional(),
    audioMaxPlays: audioMaxPlaysField.optional(),
    audioTranscript: audioTranscriptField.optional(),
    audioTranscriptReveal: audioTranscriptRevealField.optional(),
    chart: chartDataSchema.optional(),
    classification: classificationDataSchema.optional(),
    ordering: orderingDataSchema.optional(),
    group: groupDataSchema.optional(),
  })
  .optional();

const quizQuestionSchema = z
  .object({
    id: z.string().trim().min(1).max(64).optional(),
    prompt: z.string().trim().min(1, "prompt is required"),
    type: z.enum(QUESTION_TYPES).default("SINGLE_CHOICE"),
    explanation: z.string().trim().min(1).optional(),
    points: z.number().int().positive().default(1),
    // In-video checkpoint timestamp (seconds). null/omitted = end-of-lesson question.
    atSeconds: z.number().int().min(0).nullable().optional(),
    // Choice types use options; FILL_BLANK/MATCHING leave it empty and use `data`.
    options: z.array(quizOptionSchema).default([]),
    data: questionDataSchema,
    ...mediaFields,
  })
  .superRefine((q, ctx) => {
    mediaRefine(q, ctx);
    if (q.type === "FILL_BLANK") {
      if (!q.data?.blanks || q.data.blanks.length < 1) {
        ctx.addIssue({
          code: "custom",
          message: "at least 1 blank required",
          path: ["data", "blanks"],
        });
      } else {
        // The prompt must mark each blank with <1>..<n>, each exactly once.
        const nums = [...q.prompt.matchAll(/<(\d+)>/g)].map((m) => Number(m[1]));
        const n = q.data.blanks.length;
        const sorted = [...nums].sort((a, b) => a - b);
        const ok = nums.length === n && sorted.every((v, i) => v === i + 1);
        if (!ok)
          ctx.addIssue({
            code: "custom",
            message: "prompt must contain markers <1>..<n> matching the blanks, each once",
            path: ["prompt"],
          });
      }
      refineBlankDistractors(q.data, ctx);
    } else if (q.type === "MATCHING") {
      if (!q.data?.pairs || q.data.pairs.length < 2)
        ctx.addIssue({
          code: "custom",
          message: "at least 2 pairs required",
          path: ["data", "pairs"],
        });
      refineExtraRights(q.data, ctx);
    } else if (q.type === "CHART") {
      if (!q.data?.chart)
        ctx.addIssue({
          code: "custom",
          message: "chart config required",
          path: ["data", "chart"],
        });
    } else if (q.type === "CLASSIFICATION") {
      if (!q.data?.classification)
        ctx.addIssue({
          code: "custom",
          message: "classification config required",
          path: ["data", "classification"],
        });
    } else if (q.type === "ORDERING") {
      if (!q.data?.ordering)
        ctx.addIssue({
          code: "custom",
          message: "ordering config required",
          path: ["data", "ordering"],
        });
    } else if (q.type === "GROUP") {
      if (!q.data?.group || q.data.group.children.length < 1)
        ctx.addIssue({
          code: "custom",
          message: "at least 1 sub-exercise required",
          path: ["data", "group"],
        });
    } else if (q.options.length < 2) {
      ctx.addIssue({ code: "custom", message: "at least 2 options required", path: ["options"] });
    }
  });

export const quizSchema = z.object({
  passingScore: z.number().int().min(0).max(100).default(70),
  // false = questions are engagement-only (don't gate completion). See Quiz.required.
  required: z.boolean().default(true),
  // Exam features (Phase 12). timeLimit is free; pool/shuffle gated (quiz_random_pool).
  // null/0 timeLimit = untimed; null poolSize = serve all questions.
  timeLimitSeconds: z.number().int().min(0).max(86400).nullable().optional(),
  shuffleQuestions: z.boolean().optional(),
  shuffleOptions: z.boolean().optional(),
  poolSize: z.number().int().min(1).nullable().optional(),
  // Teacher-set attempt cap (D-226). null/absent = unlimited; a positive int caps
  // how many times a learner may submit. Not a paid gate — a teaching setting.
  maxAttempts: z.number().int().min(1).nullable().optional(),
  // Retake reflection (spec 2026-11-24 §6.4): when true, learners retaking from attempt 2
  // onwards are prompted with an optional reflection question before retaking.
  askRetakeReflection: z.boolean().optional(),
  questions: z.array(quizQuestionSchema).min(1, "at least 1 question required"),
});

// True when any question, answer, or matching pair carries an image/video —
// used to gate saving behind the quiz_media feature (D-140). Removing media
// (none present) is never gated, matching the module_access_lock pattern.
type MediaLeaf = {
  mediaUrl?: string | null;
  options?: { mediaUrl?: string | null }[];
  data?: {
    pairs?: { leftMedia?: unknown; rightMedia?: unknown }[];
    classification?: { cards?: { mediaUrl?: string | null }[] };
  } | null;
};
function leafUsesMedia(q: MediaLeaf): boolean {
  return (
    !!q.mediaUrl ||
    (q.options ?? []).some((o) => !!o.mediaUrl) ||
    (q.data?.pairs ?? []).some((p) => !!p.leftMedia || !!p.rightMedia) ||
    (q.data?.classification?.cards ?? []).some((c) => !!c.mediaUrl)
  );
}
export function questionsUseMedia(
  questions: (MediaLeaf & {
    type?: string;
    data?: (MediaLeaf["data"] & { group?: { children?: MediaLeaf[] } }) | null;
  })[],
): boolean {
  return questions.some(
    (q) =>
      leafUsesMedia(q) ||
      (q.type === "GROUP" && (q.data?.group?.children ?? []).some((c) => leafUsesMedia(c))),
  );
}

// True when any question is a drag-and-drop CLASSIFICATION (top-level or inside a
// GROUP child) — used to gate saving behind interactive_classification (D-175).
export function questionsUseClassification(
  questions: { type?: string; data?: { group?: { children?: { type?: string }[] } } | null }[],
): boolean {
  return questions.some(
    (q) =>
      q.type === "CLASSIFICATION" ||
      (q.type === "GROUP" &&
        (q.data?.group?.children ?? []).some((c) => c.type === "CLASSIFICATION")),
  );
}

// True when any question is a drag-and-drop ORDERING (top-level or inside a GROUP child) —
// used to gate saving behind interactive_classification, the SAME key CLASSIFICATION uses
// (D-254). Deliberately not a new feature key: `getCatalog` builds the feature set from
// FEATURE_REGISTRY rather than the DB, so a new key with no PlanFeature row on production
// would resolve to its `false` default and lock out paying Premium teachers.
export function questionsUseOrdering(
  questions: { type?: string; data?: { group?: { children?: { type?: string }[] } } | null }[],
): boolean {
  return questions.some(
    (q) =>
      q.type === "ORDERING" ||
      (q.type === "GROUP" && (q.data?.group?.children ?? []).some((c) => c.type === "ORDERING")),
  );
}

// True when any question is a composite GROUP — used to gate saving behind
// question_groups (D-175).
export function questionsUseGroup(questions: { type?: string }[]): boolean {
  return questions.some((q) => q.type === "GROUP");
}

// True when any question is an interactive CHART — used to gate saving behind
// the interactive_chart feature (D-141, Ultra). Editing a quiz that keeps its
// existing CHART questions still counts as "contains CHART" (same as media:
// only a CHART-free save is ungated).
export function questionsUseChart(questions: { type?: string }[]): boolean {
  return questions.some((q) => q.type === "CHART");
}

// Student submission: map of questionId → selected optionId(s). `attemptId` is
// sent for exam quizzes (finalizes the pending attempt started via /quiz/start).
export const quizSubmitSchema = z.object({
  answers: z.record(z.string(), z.array(z.string())),
  attemptId: z.string().min(1).optional(),
  // Proctoring signals (D-182). Sent only when the course is proctored; the server
  // ignores them otherwise, and ALWAYS recomputes `risk` itself (the schema strips
  // any client-sent risk level).
  integrity: proctorReportSchema.optional(),
  questionTimes: questionTimesSchema.optional(),
  // Wall-clock seconds the learner spent (client-measured for legacy attempts;
  // the server overrides it from `startedAt` for exam attempts). Bounded so a
  // hostile client can't store garbage: 0 → 24h. D-225.
  durationSeconds: z.number().int().min(0).max(86_400).optional(),
  // Served question ids for a full-simulation PREVIEW of a pooled/shuffled exam
  // (D-227). A real attempt reads the served set from the persisted QuizAttempt;
  // preview has none, so the client echoes which questions it was served and the
  // server grades only those. Ignored outside preview-exam.
  servedQuestionIds: z.array(z.string()).optional(),
  // Retake reflection (spec 2026-11-24 §6.4): the learner's own note after seeing
  // their result. Kept only when the teacher turned `Quiz.askRetakeReflection` on
  // AND this is not the first graded attempt. Trimmed; empty ⇒ null.
  retakeReflection: z.string().trim().max(2000, "errors.reflection.tooLong").optional(),
});

// Single in-video checkpoint check (D-143): grade one question mid-video so a
// required checkpoint can block playback on a wrong answer. `answers` is the
// question's own answer array (option ids, typed blanks, encoded chart parts, …);
// a GROUP checkpoint additionally sends its children under `groupAnswers`, keyed
// by the composite "<qid>::<childId>".
export const quizCheckSchema = z.object({
  questionId: z.string().min(1, "questionId is required"),
  answers: z.array(z.string()).max(50),
  groupAnswers: z.record(z.string(), z.array(z.string()).max(50)).optional(),
  // true = câu chèn KHÔNG bắt buộc: chỉ ghi lần trả lời đầu, không trả đúng/sai (spec 2026-11-23 §6.5).
  recordOnly: z.boolean().optional(),
});

// Body of POST /api/lessons/[id]/quiz/audio-play — claim one play of a question's
// audio (D-250). `attemptId` scopes the budget to an exam attempt; absent means the
// budget is counted for the lifetime of that question.
export const quizAudioPlaySchema = z.object({
  questionId: z.string().min(1, "questionId is required"),
  attemptId: z.string().min(1).nullable().optional(),
});

// ─── Question bank (Phase 12, D-137) ──────────────────────────────────────────
// A bank question mirrors a quiz question (prompt/type/options/data) plus tags,
// minus the in-video `atSeconds`. Same type-specific validation as quizzes.
const bankQuestionShape = {
  prompt: z.string().trim().min(1, "prompt is required"),
  type: z.enum(QUESTION_TYPES).default("SINGLE_CHOICE"),
  explanation: z.string().trim().min(1).optional(),
  points: z.number().int().positive().default(1),
  tags: z.array(z.string().trim().min(1)).max(20).default([]),
  options: z.array(bankOrChildOptionSchema).default([]),
  data: questionDataSchema,
  ...mediaFields,
};
const bankQuestionRefine = (
  q: { type: string; data?: unknown; options: unknown[] },
  ctx: z.RefinementCtx,
) => {
  const data = q.data as
    | {
        blanks?: { accept: string[]; distractors?: string[] }[];
        pairs?: { right: string }[];
        extraRights?: string[];
        chart?: unknown;
        classification?: unknown;
        ordering?: unknown;
        group?: { children?: unknown[] };
      }
    | undefined;
  if (q.type === "FILL_BLANK") {
    if (!data?.blanks || data.blanks.length < 1)
      ctx.addIssue({
        code: "custom",
        message: "at least 1 blank required",
        path: ["data", "blanks"],
      });
    refineBlankDistractors(data, ctx);
  } else if (q.type === "MATCHING") {
    if (!data?.pairs || data.pairs.length < 2)
      ctx.addIssue({
        code: "custom",
        message: "at least 2 pairs required",
        path: ["data", "pairs"],
      });
    refineExtraRights(data, ctx);
  } else if (q.type === "CHART") {
    if (!data?.chart)
      ctx.addIssue({ code: "custom", message: "chart config required", path: ["data", "chart"] });
  } else if (q.type === "CLASSIFICATION") {
    if (!data?.classification)
      ctx.addIssue({
        code: "custom",
        message: "classification config required",
        path: ["data", "classification"],
      });
  } else if (q.type === "ORDERING") {
    // The bank UI does not offer ORDERING (BankManager filters it out), but the schema is
    // shared with course backup/restore, so validate it here rather than let a payload-free
    // ORDERING row through a restore.
    if (!data?.ordering)
      ctx.addIssue({
        code: "custom",
        message: "ordering config required",
        path: ["data", "ordering"],
      });
  } else if (q.type === "GROUP") {
    if (!data?.group || (data.group.children ?? []).length < 1)
      ctx.addIssue({
        code: "custom",
        message: "at least 1 sub-exercise required",
        path: ["data", "group"],
      });
  } else if (q.options.length < 2) {
    ctx.addIssue({ code: "custom", message: "at least 2 options required", path: ["options"] });
  }
};
export const bankQuestionCreateSchema = z.object(bankQuestionShape).superRefine(bankQuestionRefine);
// PATCH: `type`/`points`/`tags`/`options` carry create defaults — see `withoutDefaults` (D-279/D-280).
// Answer-shape validation moved to `assertBankAnswerShape` so the route can validate the merged
// `{ type, data, options }` against the existing DB row when only a subset is sent.
export const bankQuestionUpdateSchema = z
  .object({
    ...withoutDefaults(bankQuestionShape),
    explanation: z.string().trim().min(1).nullable(),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, { message: "nothing to update" });

/** Validate a merged `{ type, data, options }` bank question shape, throwing `ZodError` on failure. */
export function assertBankAnswerShape(q: {
  type: string;
  data?: unknown;
  options: unknown[];
}): void {
  z.custom<{ type: string; data?: unknown; options: unknown[] }>()
    .superRefine(bankQuestionRefine)
    .parse(q);
}

// Bank listing: search + tag/type filter + server pagination (D-120).
export const bankListQuerySchema = z.object({
  q: z.string().trim().optional(),
  tag: csvString(),
  type: csvEnum(QUESTION_TYPES),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// Copy selected bank questions into a quiz (snapshot). lessonId comes from the route.
export const fromBankSchema = z.object({
  bankQuestionIds: z.array(z.string().min(1)).min(1, "select at least one question"),
});

// ─── Assignments & submissions (Phase 11, D-135) ──────────────────────────────
export const SUBMISSION_TYPES = ["TEXT", "FILE"] as const;
export const SUBMISSION_STATUSES = ["SUBMITTED", "GRADED", "RETURNED"] as const;

// A grading rubric: named criteria each worth some points. The criteria points
// must sum to the assignment's maxPoints (checked in the route against maxPoints).
export const rubricSchema = z.object({
  criteria: z
    .array(
      z.object({
        title: z.string().trim().min(1, "criterion title is required").max(200),
        description: z.string().trim().max(1000).optional(),
        maxPoints: z.number().int().min(0).max(100000),
      }),
    )
    .min(1, "at least 1 criterion required")
    .max(20)
    .superRefine((criteria, ctx) => {
      const seen = new Set<string>();
      criteria.forEach((criterion, index) => {
        const title = criterion.title.trim();
        if (seen.has(title)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "errors.rubric.duplicateCriterion",
            path: [index, "title"],
          });
        }
        seen.add(title);
      });
    }),
});

// One option of a CHOICE question (D-420). `id` is client-generated and must
// stay stable: a submission stores it.
const assignmentChoiceOptionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  text: z.string().trim().min(1, "option text is required").max(500),
  description: z.string().trim().max(1000).optional(),
});

const assignmentChoiceSchema = z.object({
  multiple: z.boolean(),
  options: z.array(assignmentChoiceOptionSchema).min(MIN_CHOICE_OPTIONS).max(MAX_CHOICE_OPTIONS),
  allowOther: z.boolean(),
  // Empty = use the i18n default label.
  otherLabel: z.string().trim().max(200).optional(),
  // Present = an explanation box. Turning the box off means omitting the field,
  // so an empty string is an error, not a silent "off".
  explainLabel: z.string().trim().min(1).max(200).optional(),
});

// One question inside an assignment (D-256, CHOICE since D-420). `id` is
// client-generated and must stay stable: it keys the answer body in R2 AND the
// per-question score.
const assignmentQuestionSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    prompt: z.string().trim().min(1, "question prompt is required").max(2000),
    inputKind: z.enum(ASSIGNMENT_INPUT_KINDS),
    minWords: z.number().int().min(0).max(10000).optional(),
    maxWords: z.number().int().min(1).max(10000).optional(),
    minChars: z.number().int().min(0).max(20000).optional(),
    maxChars: z.number().int().min(1).max(20000).optional(),
    maxPoints: z.number().int().min(0).max(100000),
    context: z.string().trim().max(2000).optional(),
    hint: z.string().trim().max(1000).optional(),
    choice: assignmentChoiceSchema.optional(),
    sample: z.string().trim().max(5000).optional(),
    explanation: z.string().trim().max(5000).optional(),
  })
  // Cross-field rules live on the QUESTION, never on `assignmentSchema` itself:
  // course-backup-schema.ts calls assignmentSchema.extend().
  .superRefine((q, ctx) => {
    if (q.minWords != null && q.maxWords != null && q.minWords > q.maxWords) {
      ctx.addIssue({
        code: "custom",
        message: "minWords must not exceed maxWords",
        path: ["minWords"],
      });
    }
    if (q.minChars != null && q.maxChars != null && q.minChars > q.maxChars) {
      ctx.addIssue({
        code: "custom",
        message: "minChars must not exceed maxChars",
        path: ["minChars"],
      });
    }
    // The submit route refuses a CHOICE explanation over MAX_CHOICE_TEXT_CHARS,
    // so a higher limit would promise room that ends in a 400 (D-422). Only
    // where an explanation box exists — without one the limits count nothing.
    if (q.inputKind === "CHOICE" && q.choice?.explainLabel) {
      for (const key of ["minChars", "maxChars"] as const) {
        if ((q[key] ?? 0) > MAX_CHOICE_TEXT_CHARS) {
          ctx.addIssue({
            code: "custom",
            message: `${key} must not exceed ${MAX_CHOICE_TEXT_CHARS} on a CHOICE explanation`,
            path: [key],
          });
        }
      }
    }
    if (q.inputKind === "CHOICE" && !q.choice) {
      ctx.addIssue({ code: "custom", message: "choice config is required", path: ["choice"] });
    }
    if (q.inputKind !== "CHOICE" && q.choice) {
      ctx.addIssue({
        code: "custom",
        message: "choice config is only allowed on CHOICE questions",
        path: ["choice"],
      });
    }
    if (q.choice) {
      const ids = q.choice.options.map((o) => o.id);
      if (new Set(ids).size !== ids.length) {
        ctx.addIssue({
          code: "custom",
          message: "option ids must be unique",
          path: ["choice", "options"],
        });
      }
    }
  });

// PUT /api/lessons/[id]/assignment — teacher creates/updates the config. rubric
// null clears it (never gated); a non-null rubric is plan-gated (grading_rubric).
export const assignmentSchema = z.object({
  maxPoints: z.number().int().min(1).max(100000).default(100),
  dueAt: z.coerce.date().nullable().optional(),
  allowLate: z.boolean().default(true),
  askRevisionReason: z.boolean().optional(),
  submissionTypes: z.array(z.enum(SUBMISSION_TYPES)).min(1, "pick at least one submission type"),
  maxFileSizeMB: z.number().int().min(1).max(100).default(10),
  maxFiles: z.number().int().min(1).max(20).default(3),
  rubric: rubricSchema.nullable().optional(),
  // null/[] clears the questions (back to a single free-form box). The
  // cross-field rules — Σ maxPoints and mutual exclusion with `rubric` — live in
  // the ROUTE on purpose: course-backup-schema.ts calls assignmentSchema.extend()
  // and a `.refine()` here would turn this into a ZodEffects and break it.
  questions: z.array(assignmentQuestionSchema).max(MAX_ASSIGNMENT_QUESTIONS).nullable().optional(),
});

// R2 object descriptor for a submitted file attachment (returned by the upload route).
const attachmentSchema = z.object({
  key: z.string().trim().min(1),
  name: z.string().trim().min(1).max(300),
  size: z.number().int().min(0),
  mime: z.string().trim().min(1).max(200),
});

// POST /api/lessons/[id]/submissions — student submit/resubmit. content = Tiptap
// block JSON (opaque; stored in R2). At least one of content/attachments per the
// assignment's submissionTypes is enforced in the route.
export const submissionCreateSchema = z.object({
  content: z.unknown().optional(),
  // Multi-question assignments (D-256) post a map keyed by question id. A value is
  // a plain STRING for a SHORT question and a Tiptap doc for a LONG one — the
  // union has to stay open here or a valid short answer 400s for no visible reason.
  answers: z.record(z.string().trim().min(1).max(64), z.unknown()).optional(),
  attachments: z.array(attachmentSchema).default([]),
  // Lý do chỉnh sửa của lần nộp ≥ 2 — tuỳ chọn (spec 2026-11-24 §6.3).
  revisionReason: z.string().trim().max(2000, "errors.reflection.tooLong").optional(),
});

// GET /api/courses/[id]/gradebook — teacher view paginates enrolled students.
export const gradebookQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// POST /api/lessons/[id]/integrity-review — đánh dấu đã xem (D-441).
// Server trả về đúng id các lượt cảnh báo đã hiển thị; client gửi lại đúng danh sách đó.
export const integrityReviewSchema = z.object({
  attemptIds: z.array(z.string().trim().min(1).max(64)).min(1).max(500),
});

// PATCH /api/submissions/[id] — teacher grades. rubricScores (when present) must
// sum to `grade` and is validated against the assignment's rubric in the route.
// When status is RETURNED, grade is omitted/ignored (stored as null).
export const submissionGradeSchema = z
  .object({
    grade: z.number().int().min(0).nullable().optional(),
    rubricScores: z
      .array(
        z.object({
          title: z.string().trim().min(1),
          score: z.number().int().min(0),
          // Per-question scores match on id, not title (D-256): two questions with
          // the same prompt text would otherwise overwrite each other's score.
          // Optional so existing rubric payloads stay valid.
          questionId: z.string().trim().min(1).max(64).optional(),
        }),
      )
      .optional(),
    feedback: z.string().trim().max(5000).nullable().optional(),
    status: z.enum(["GRADED", "RETURNED"]).default("GRADED"),
  })
  .superRefine((data, ctx) => {
    if (data.status === "GRADED" && typeof data.grade !== "number") {
      ctx.addIssue({
        code: "custom",
        path: ["grade"],
        message: "Grade is required when status is GRADED",
      });
    }
  });

// ─── Discussion ───────────────────────────────────────────────────────────────
export const discussionMessageSchema = z
  .object({
    // Body or image (or both); a message may be image-only. See D-89/A5.
    body: z.string().trim().max(5000).optional().default(""),
    imageUrl: httpUrl().max(2048).optional(),
    parentId: z.string().min(1).optional(),
    // Values of a structured post; checked against the lesson's fields in the route.
    fields: z.record(z.string().max(40), z.union([z.string().max(2000), z.number()])).optional(),
  })
  .refine((v) => v.body.trim().length > 0 || !!v.imageUrl || !!v.fields, {
    message: "message or image is required",
    path: ["body"],
  });

// ─── Notes & highlights (D-145) ───────────────────────────────────────────────
// Learner annotations on lessons. Kind is derived from the payload:
//   anchor        → reading highlight (body optional, color allowed)
//   timestampSec  → video note (body required)
//   neither       → free-standing lesson note (body required)
export const NOTE_COLOR_KEYS = ["yellow", "green", "blue", "pink"] as const;
export type NoteColorKey = (typeof NOTE_COLOR_KEYS)[number];

// W3C text-quote selector over the rendered lesson body. `.strict()` + max
// lengths bound the stored JSON (anti-abuse; the anchor is client-derived).
const noteAnchorSchema = z
  .object({
    exact: z.string().min(1).max(1000),
    prefix: z.string().max(64).optional(),
    suffix: z.string().max(64).optional(),
    // Index of the top-level block in the reading container — a re-anchoring
    // hint when the quote matches more than once.
    blockIndex: z.number().int().min(0).max(5000).optional(),
  })
  .strict();
export type NoteAnchor = z.infer<typeof noteAnchorSchema>;

export const lessonNoteCreateSchema = z
  .object({
    body: z.string().trim().max(4000).optional().default(""),
    anchor: noteAnchorSchema.optional(),
    color: z.enum(NOTE_COLOR_KEYS).optional(),
    timestampSec: z.number().int().min(0).max(86_400).optional(),
  })
  .refine((v) => !(v.anchor && v.timestampSec != null), {
    message: "anchor and timestampSec are mutually exclusive",
    path: ["timestampSec"],
  })
  .refine((v) => (v.anchor ? true : v.body.length > 0), {
    message: "body is required for a note without a highlight",
    path: ["body"],
  })
  .refine((v) => (v.color ? !!v.anchor : true), {
    message: "color requires an anchor",
    path: ["color"],
  });

// Anchor and timestamp are immutable in v1 — only the note text/color change.
export const lessonNoteUpdateSchema = z
  .object({
    body: z.string().trim().max(4000).optional(),
    color: z.enum(NOTE_COLOR_KEYS).optional(),
  })
  .refine((v) => v.body !== undefined || v.color !== undefined, {
    message: "nothing to update",
    path: ["body"],
  });

// ─── Notifications (Phase 8) ──────────────────────────────────────────────────
// Broadcast types an admin may create (mirrors the Prisma NotificationType enum,
// minus TRANSACTIONAL which is only ever created server-side by app events like
// course invites). z.enum per D-15.
export const BROADCAST_TYPES = ["MARKETING", "SYSTEM"] as const;

// CTA must be an internal path ("/...") — blocks open-redirects. "//host" and
// "/\host" are protocol-relative (another origin), so they are refused too.
// Plain string elsewhere; never rendered as HTML.
const internalPath = z
  .string()
  .trim()
  .regex(/^\/[^\s]*$/, "ctaUrl must be an internal path starting with /")
  .refine(
    (v) => !v.startsWith("//") && !v.startsWith("/\\"),
    "ctaUrl must be an internal path starting with /",
  );

// Admin-created campaign / announcement. audience is implicitly ALL.
export const notificationBroadcastSchema = z.object({
  type: z.enum(BROADCAST_TYPES),
  title: z.string().trim().min(1, "errors.field.broadcastTitleRequired").max(140),
  body: z.string().trim().min(1, "errors.field.broadcastBodyRequired").max(2000),
  ctaUrl: internalPath.nullable().optional(),
  icon: z.string().trim().min(1).max(64).nullable().optional(),
  // Schedule the campaign; omitted = publish now. expiresAt null = never expires.
  publishAt: z.coerce.date().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
  // Optional client-supplied key to make retries safe (no duplicate campaign).
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

// Per-user consent toggle.
export const notificationPreferenceSchema = z.object({
  marketingOptIn: z.boolean(),
});

// ─── Phase 13: class & communication ──────────────────────────────────────────
// Teacher-composed course announcement (13a). ctaUrl is an internal path (reuses
// the open-redirect guard). sendEmail also emails enrolled students (Ultra gate).
export const courseAnnouncementSchema = z.object({
  title: z.string().trim().min(1, "title is required").max(140),
  body: z.string().trim().min(1, "body is required").max(2000),
  ctaUrl: internalPath.nullable().optional(),
  publishAt: z.coerce.date().optional(),
  sendEmail: z.boolean().optional().default(false),
  // Required in pha 2 (S6a): announcements target a class, not free learners.
  classId: z.string().min(1, "classId is required"),
});

// Co-teacher invite by email (13b) — must resolve to an existing teacher-role user.
export const coTeacherInviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email is required").max(254),
});

// Invitee response to a co-teacher invite (13b).
export const teacherInviteRespondSchema = z.object({
  action: z.enum(["accept", "decline"]),
});

// Course ownership transfer (D-263). The invitee must resolve to an existing,
// verified, non-banned teacher — checked in the route, not here.
export const ownerTransferPreviewSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email is required").max(254),
  keepAsCoTeacher: z.boolean().default(true),
});

export const ownerTransferCreateSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email is required").max(254),
  keepAsCoTeacher: z.boolean(),
  message: z.string().trim().max(500).optional(),
});

// Kept separate from teacherInviteRespondSchema on purpose: the two flows are
// expected to diverge (a transfer response may later carry extra confirmation).
export const ownerTransferRespondSchema = z.object({
  action: z.enum(["accept", "decline"]),
});

// Live session (13c). https-only join URL; startsAt must be in the future (checked
// in the route against `now`). durationMinutes bounded to a sane range.
export const liveSessionSchema = z.object({
  title: z.string().trim().min(1, "title is required").max(160),
  url: z
    .string()
    .trim()
    .url("A valid URL is required")
    .max(2048)
    .refine((u) => u.startsWith("https://"), "URL must be https"),
  note: z.string().trim().max(1000).nullable().optional(),
  startsAt: z.coerce.date(),
  durationMinutes: z.coerce.number().int().min(5).max(600).optional().default(60),
  // Class receiving the session; null/absent = the whole course (P3-5).
  classId: z.string().min(1).nullable().optional(),
});

// `durationMinutes` defaults to 60 on create; see `withoutDefaults` for why a
// PATCH must not inherit that.
export const liveSessionUpdateSchema = z.object(withoutDefaults(liveSessionSchema.shape)).partial();

// Inbox query (cursor pagination). unreadOnly trims to actionable items.
export const notificationQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  unreadOnly: z.coerce.boolean().optional(),
});

// ─── Payments ─────────────────────────────────────────────────────────────────
/**
 * Purchasable billing intervals. Must stay in sync with TERM_DAYS in
 * subscription-core.ts — an interval accepted here but missing there passes
 * checkout and then throws when the paid order is fulfilled. QUARTER: D-272.
 */
export const BILLING_INTERVALS = ["MONTH", "QUARTER", "YEAR"] as const;

const planKeyRe = /^[a-z0-9_]+$/;
const planKeyField = z.string().trim().min(1).max(64).regex(planKeyRe);

export const checkoutSchema = z.object({
  planKey: planKeyField,
  interval: z.enum(BILLING_INTERVALS),
  provider: z.enum(["MOMO", "VNPAY", "VIETQR"]),
  // Optional discount code (D-153) — server re-resolves and reprices; the
  // client never sends amounts.
  discountCode: z.string().trim().min(1).max(64).optional(),
});

// ─── Discounts (D-153, AUTO campaigns D-160) ──────────────────────────────────
const discountCodeRe = /^[A-Za-z0-9_-]{4,32}$/;

// Numeric/window rules shared by create and (merged) update: PERCENT is 1–99 so a
// code can never zero an order (the core also clamps to MIN_ORDER_TOTAL);
// maxDiscountAmount is a PERCENT-only concept; windows must be ordered.
const discountNumericRules = (
  d: {
    type?: "PERCENT" | "FIXED";
    value?: number;
    maxDiscountAmount?: number | null;
    startsAt?: Date | null;
    endsAt?: Date | null;
  },
  ctx: z.RefinementCtx,
) => {
  if (d.type === "PERCENT" && d.value != null && d.value > 99) {
    ctx.addIssue({
      code: "custom",
      path: ["value"],
      message: "errors.field.discountValuePercent",
    });
  }
  if (d.type === "FIXED" && d.maxDiscountAmount != null) {
    ctx.addIssue({
      code: "custom",
      path: ["maxDiscountAmount"],
      message: "errors.field.maxDiscountPercentOnly",
    });
  }
  if (d.startsAt && d.endsAt && d.endsAt <= d.startsAt) {
    ctx.addIssue({
      code: "custom",
      path: ["endsAt"],
      message: "errors.field.endsAtAfterStarts",
    });
  }
};

// Kind ↔ code pairing (D-160): a CODE must carry a valid code; an AUTO campaign
// must not (it is auto-applied, never typed). `kind` absent ⇒ CODE (create
// default). Applied to create + the merged-row consistency check, not to the
// bare partial update (which can't see the existing kind).
const discountKindCodeRule = (
  d: { kind?: "CODE" | "AUTO"; code?: string | null },
  ctx: z.RefinementCtx,
) => {
  const kind = d.kind ?? "CODE";
  const code = d.code?.trim() ?? "";
  if (kind === "AUTO") {
    if (code !== "") {
      ctx.addIssue({
        code: "custom",
        path: ["code"],
        message: "errors.field.autoNoCode",
      });
    }
  } else if (!discountCodeRe.test(code)) {
    ctx.addIssue({
      code: "custom",
      path: ["code"],
      message: "errors.field.discountCodeMin",
    });
  }
};

const discountBase = z.object({
  kind: z.enum(DISCOUNT_KINDS).optional(),
  // Regex is enforced kind-aware by discountKindCodeRule (required for CODE,
  // forbidden for AUTO), so the field itself is just an optional trimmed string.
  code: z.string().trim().optional(),
  name: z.string().trim().min(1, "name is required"),
  type: z.enum(DISCOUNT_TYPES),
  value: z.number().int().min(1),
  maxDiscountAmount: z.number().int().min(1).nullable().optional(),
  minOrderAmount: z.number().int().min(1, "errors.field.minOrderMin").nullable().optional(),
  planKeys: z.array(z.string().trim().min(1)).optional(),
  intervals: z.array(z.enum(BILLING_INTERVALS)).optional(),
  startsAt: z.coerce.date().nullable().optional(),
  endsAt: z.coerce.date().nullable().optional(),
  maxRedemptions: z.number().int().min(1).nullable().optional(),
  maxRedemptionsPerUser: z.number().int().min(1).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const discountCreateSchema = discountBase
  .superRefine(discountNumericRules)
  .superRefine(discountKindCodeRule);
export const discountUpdateSchema = discountBase.partial().superRefine(discountNumericRules);
// PATCH merges the DB row with the patch and re-checks the cross-field rules
// here (a partial alone can't see e.g. an existing PERCENT type when only
// `value` changes, or the existing kind when validating code presence).
export const discountConsistencySchema = z
  .object({
    kind: z.enum(["CODE", "AUTO"]),
    code: z.string().nullable(),
    type: z.enum(["PERCENT", "FIXED"]),
    value: z.number().int().min(1),
    maxDiscountAmount: z.number().int().nullable(),
    startsAt: z.date().nullable(),
    endsAt: z.date().nullable(),
  })
  .superRefine(discountNumericRules)
  .superRefine(discountKindCodeRule);

export const discountValidatePreviewSchema = z.object({
  code: z.string().trim().min(1).max(64),
  planKey: planKeyField,
  interval: z.enum(BILLING_INTERVALS),
});

export const downgradeSchema = z.object({
  planKey: planKeyField,
});

export const adminOrderStatusSchema = z.object({
  status: z.enum(["PAID", "CANCELED"]),
});

// Bank-notification payload forwarded by the owner's phone app (D-134). Only
// package_name/text drive matching; only timestamp is kept for the audit trail
// (title is still accepted, not stored — D-499 #126).
export const vietqrWebhookSchema = z.object({
  package_name: z.string(),
  text: z.string().max(2000),
  title: z.string().optional(),
  timestamp: z.number().optional(),
});

// ─── Admin orders listing (server-side filter + pagination) ────────────────────

/**
 * Đọc một query param dạng CSV thành mảng — dùng cho filter multi-select.
 *
 * Hai quyết định cố ý:
 *  1. Giá trị không thuộc enum bị **lọc bỏ**, KHÔNG throw. Một bookmark cũ hay
 *     một link người khác gửi phải hiện được danh sách, không phải ăn 400.
 *  2. Không còn giá trị hợp lệ nào ⇒ `undefined`, KHÔNG phải `[]`. Prisma dịch
 *     `{ in: [] }` thành khớp 0 dòng, nên mảng rỗng sẽ làm bảng trắng trơn.
 */
export function csvEnum<T extends string>(values: readonly [T, ...T[]]) {
  const allowed = new Set<string>(values);
  return z.preprocess(
    (v) => {
      if (typeof v !== "string") return undefined;
      const picked = v
        .split(",")
        .map((s) => s.trim())
        .filter((s) => allowed.has(s));
      return picked.length > 0 ? picked : undefined;
    },
    z.array(z.enum(values)).optional(),
  );
}

/**
 * Như `csvEnum` nhưng cho tập giá trị không liệt kê được trước (id khoá học,
 * id chủ đề, thẻ do giáo viên tự đặt). Chỉ bỏ phần tử rỗng — không có enum để
 * đối chiếu. An toàn với Prisma vì `{ in: [...] }` là truy vấn tham số hoá.
 */
export function csvString() {
  return z.preprocess((v) => {
    if (typeof v !== "string") return undefined;
    const picked = v
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return picked.length > 0 ? picked : undefined;
  }, z.array(z.string()).optional());
}

export const adminOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  q: z.string().trim().optional(),
  status: csvEnum(["PENDING", "PAID", "CANCELED", "EXPIRED", "FAILED"] as const),
  plan: csvString(),
  provider: csvEnum(["MOMO", "VNPAY", "VIETQR"] as const),
  from: z.string().optional(),
  to: z.string().optional(),
});

// ─── Admin audit log listing (server-side filter + pagination) ─────────────────
export const adminAuditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  action: csvEnum(ADMIN_AUDIT_ACTIONS),
  resource: csvEnum(ADMIN_AUDIT_RESOURCES),
  actor: z.string().trim().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

// ─── Admin console (user management) ──────────────────────────────────────────
// Admins may set a user to teacher/student only — "admin" is never assignable
// through the console (granted via seed/promotion at the DB level).
export const adminSetRoleSchema = z.object({
  role: z.enum(["student", "teacher"]),
});

// Tạo theo lô tài khoản demo/marketing (D-343) — chỉ 2 role, không có admin.
export const adminCreateDemoAccountsSchema = z.object({
  role: z.enum(["teacher", "student"]),
  count: z.number().int().min(1).max(50),
});

// Editable profile fields. All optional → PATCH sends only what changed.
// Profile-only. `tier` is deliberately NOT here: a paid tier must always carry an
// expiry, so it can only be set through PATCH /api/admin/users/[id]/tier, which
// routes through grantTierByAdmin. Adding `tier` back here would reintroduce the
// perpetual-grant bug (a paid tier with tierExpiresAt = null).
export const adminUpdateUserSchema = z
  .object({
    name: z.string().trim().min(1, "errors.field.required").max(120, "errors.field.nameTooLong"),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(254, "errors.field.emailTooLong")
      .email("errors.field.emailInvalid"),
  })
  .partial();

export const adminSetTierSchema = z.object({
  tier: z.enum(["free", "premium", "ultra"]),
  months: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]).optional(),
});

export const adminBanSchema = z.object({
  reason: z.string().trim().min(1).max(500).optional(),
  // Ban duration in seconds; omitted = permanent.
  banExpiresIn: z.number().int().positive().optional(),
});

// Reset learner progress (LessonProgress rows) inside one course. Enrollment is
// kept — only the per-lesson progress is wiped. `courseId` comes from the route.
//   - userId omitted   → reset for every learner (lesson-wide / course-wide).
//   - lessonId omitted → reset across the whole course; else just that lesson.
export const adminResetProgressSchema = z.object({
  userId: z.string().min(1).optional(),
  lessonId: z.string().min(1).optional(),
});

// ─── Subscription plans & features (admin console) ────────────────────────────
/**
 * One purchasable term of a plan, written to PlanPrice — the rows /pricing,
 * /upgrade and checkout all read (D-284; before that only MONTH was editable).
 *
 * `amount: null` deactivates that term (the plan stops selling it: /pricing hides
 * the tab, checkout answers INVALID_PLAN) rather than deleting the row, so the
 * previous price survives for order history. `savingPct: null` = derive the
 * badge from the MONTH price; a number pins it (see resolveSavingPct).
 */
export const planPriceInputSchema = z.object({
  amount: z.number().int().min(0).nullable(),
  savingPct: z.number().int().min(0).max(99).nullable().optional(),
  showSaving: z.boolean().optional(),
});

export const planCreateSchema = z.object({
  key: z.string().trim().max(64).regex(planKeyRe, "key: lowercase letters, digits, underscore"),
  name: z.string().trim().min(1, "name is required"),
  rank: z.number().int().min(0),
  description: z.string().trim().min(1).nullable().optional(),
  // Prices keyed by term. An absent key leaves that term untouched, which is
  // what makes PATCH partial per-term as well as per-field.
  prices: z.partialRecord(z.enum(BILLING_INTERVALS), planPriceInputSchema).optional(),
  badge: z.string().trim().min(1).nullable().optional(),
  order: z.number().int().optional(),
  isActive: z.boolean().optional(),
});
export const planUpdateSchema = planCreateSchema.partial();

export const featureCreateSchema = z.object({
  key: z.string().trim().regex(planKeyRe, "key: lowercase letters, digits, underscore"),
  name: z.string().trim().min(1, "name is required"),
  description: z.string().trim().min(1).nullable().optional(),
  icon: z.string().trim().min(1).nullable().optional(),
  category: z.string().trim().min(1).nullable().optional(),
  order: z.number().int().optional(),
  enabled: z.boolean().optional(),
  valueType: z.enum(["boolean", "number", "enum"]).optional(),
  enumOptions: z.array(z.string().trim().min(1)).optional(),
  unit: z.string().trim().min(1).nullable().optional(),
});
export const featureUpdateSchema = featureCreateSchema.partial();

// Set one matrix cell. value is null for boolean; a number-string or enum option otherwise.
export const planFeatureSetSchema = z.object({
  planId: z.string().min(1),
  featureId: z.string().min(1),
  enabled: z.boolean(),
  value: z.string().trim().min(1).nullable().optional(),
});

// ─── Certificates ─────────────────────────────────────────────────────────────
const hexColor = z
  .string()
  .trim()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "must be a hex color");

// PUT /api/courses/[id]/proctor (D-182). `pledgeText` is retyped by the learner,
// so keep it short enough to be typeable and long enough to be deliberate.
export const proctorConfigSchema = z.object({
  enabled: z.boolean(),
  // i18n keys, not zod prose: both bounds are reachable from the settings form,
  // and raw English degrades to "Invalid data." under the box.
  awayGraceSeconds: z
    .number()
    .int("errors.field.graceRange")
    .min(5, "errors.field.graceRange")
    .max(600, "errors.field.graceRange"),
  pledgeText: z
    .string()
    .trim()
    .min(4, "errors.field.pledgeLength")
    .max(120, "errors.field.pledgeLength"),
});

export const CERT_LANGS = ["vi", "en"] as const;
export const CERT_MODES = ["builtin", "custom"] as const;

// PUT /api/courses/[id]/certificate. All optional so the client can patch.
export const certConfigSchema = z
  .object({
    enabled: z.boolean(),
    language: z.enum(CERT_LANGS),
    mode: z.enum(CERT_MODES),
    templateId: z.string().trim().min(1).max(64).nullable(),
    accentColor: hexColor.nullable(),
    logoKey: z.string().trim().min(1).max(300).nullable(),
    signatureKey: z.string().trim().min(1).max(300).nullable(),
    issuerName: z.string().trim().max(120, "errors.field.issuerTooLong").nullable(),
    issuerTitle: z.string().trim().max(120, "errors.field.issuerTooLong").nullable(),
    // Phase B (accepted but unused until B ships):
    uploadKey: z.string().trim().min(1).max(300).nullable(),
    uploadType: z.enum(["image", "pdf"]).nullable(),
    anchors: z
      .array(
        z.object({
          field: z.enum(["studentName", "completionDate", "courseTitle", "credentialId", "qr"]),
          x: z.number().min(0).max(1),
          y: z.number().min(0).max(1),
          fontSize: z.number().min(0).max(1),
          color: hexColor,
          align: z.enum(["left", "center", "right"]),
          font: z.enum(["serif", "sans", "script"]),
        }),
      )
      .nullable(),
  })
  .partial();

export const certRevokeRequestSchema = z.object({
  certificateId: z.string().trim().min(1),
  reason: z
    .string()
    .trim()
    .min(3, "errors.field.revokeReasonLength")
    .max(1000, "errors.field.revokeReasonLength"),
});

export const certRevokeResolveSchema = z.object({
  action: z.enum(["approve", "reject"]),
});

// Query for GET /api/courses/[id]/audio-plays (D-251): one learner × one lesson.
// Deliberately narrow — this route returns per-play timestamps, so it is never a
// bulk export.
export const audioPlaysQuerySchema = z.object({
  userId: z.string().min(1),
  lessonId: z.string().min(1),
});

// ─── Comment templates (Phase 2b, D-433) ──────────────────────────────────────
export const commentTemplateCreateSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "errors.field.required")
    .max(500, "errors.field.commentTemplateTooLong"),
});

export const lessonReminderSchema = z.object({
  userIds: z.array(z.string().min(1)).optional(),
});

// Body of POST /api/lessons/[id]/video-watch (spec 2026-11-23 §6.2). Ghi nhận xem video, best-effort.
export const videoWatchEventSchema = z.object({
  sessionId: z.string().min(8).max(64),
  event: z.enum(["play", "beat", "ended"]),
  position: z.number().finite().min(0).max(86400),
  duration: z.number().finite().min(0).max(86400),
  fromEnded: z.boolean().optional(),
});

// Body of POST /api/lessons/[id]/activity (spec 2026-11-24 §6.2). Nhịp thời gian trong bài, best-effort.
export const lessonActivitySchema = z.object({
  kind: z.enum(["open", "beat"]),
});
