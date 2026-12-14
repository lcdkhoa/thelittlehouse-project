import { describe, expect, it } from "vitest";
import {
  LESSON_TYPES,
  MEDIA_KINDS,
  RESERVED_COURSE_SLUGS,
  adminAuditLogsQuerySchema,
  adminBanSchema,
  adminGrantSeatsSchema,
  adminOrdersQuerySchema,
  adminResetProgressSchema,
  adminSetRoleSchema,
  adminSetTierSchema,
  adminUpdateUserSchema,
  assertBankAnswerShape,
  assignmentSchema,
  audioPlaysQuerySchema,
  bankListQuerySchema,
  bankQuestionCreateSchema,
  bankQuestionUpdateSchema,
  certConfigSchema,
  certRevokeRequestSchema,
  certRevokeResolveSchema,
  changePasswordSchema,
  checkoutSchema,
  coTeacherInviteSchema,
  courseAnnouncementSchema,
  courseCreateSchema,
  courseInviteSchema,
  courseSettingSchema,
  courseUpdateSchema,
  discountConsistencySchema,
  discountCreateSchema,
  discountUpdateSchema,
  discountValidatePreviewSchema,
  discussionMessageSchema,
  downgradeSchema,
  featureCreateSchema,
  fromBankSchema,
  gradebookQuerySchema,
  lessonContentSchema,
  lessonCreateSchema,
  lessonUpdateSchema,
  lessonNoteCreateSchema,
  lessonNoteUpdateSchema,
  lessonProgressSchema,
  liveSessionSchema,
  liveSessionUpdateSchema,
  moduleCreateSchema,
  moduleUnlockSchema,
  moduleUpdateSchema,
  notificationBroadcastSchema,
  notificationPreferenceSchema,
  notificationQuerySchema,
  planCreateSchema,
  planFeatureSetSchema,
  proctorConfigSchema,
  questionDataSchema,
  questionsUseChart,
  questionsUseClassification,
  questionsUseGroup,
  questionsUseMedia,
  quizCheckSchema,
  quizSchema,
  quizSubmitSchema,
  sectionCreateSchema,
  sectionUpdateSchema,
  selfRoleSchema,
  seriesCreateSchema,
  submissionCreateSchema,
  submissionGradeSchema,
  teacherInviteRespondSchema,
  updateProfileSchema,
  vietqrWebhookSchema,
} from "./validation";

const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) =>
  schema.safeParse(v).success;

// ─── Account ──────────────────────────────────────────────────────────────────
describe("selfRoleSchema", () => {
  it("accepts student/teacher, rejects admin", () => {
    expect(ok(selfRoleSchema, { role: "teacher" })).toBe(true);
    expect(ok(selfRoleSchema, { role: "admin" })).toBe(false);
  });
});

describe("updateProfileSchema", () => {
  it("accepts a valid partial profile", () => {
    expect(ok(updateProfileSchema, { name: "Jo", phone: "0900000000" })).toBe(true);
    expect(ok(updateProfileSchema, {})).toBe(true);
  });
  it("rejects an over-long phone or a bad image url", () => {
    // 21 chars — the length a browser-autofilled email lands on, which is how
    // this rule started failing saves with a generic message (D-313).
    expect(ok(updateProfileSchema, { phone: "lcdkhoa1992@gmail.com" })).toBe(false);
    expect(ok(updateProfileSchema, { image: "not-a-url" })).toBe(false);
  });
  it("no longer accepts a username field", () => {
    // Removed in D-313 — email + id are the identity. `.partial()` on a schema
    // without the key means an incoming `username` is simply stripped, never
    // written, so this must parse clean rather than throw.
    const parsed = updateProfileSchema.parse({ name: "Jo", username: "jo_99" });
    expect(parsed).not.toHaveProperty("username");
  });
});

describe("changePasswordSchema", () => {
  it("requires an 8+ char new password", () => {
    expect(ok(changePasswordSchema, { currentPassword: "x", newPassword: "longenough" })).toBe(
      true,
    );
    expect(ok(changePasswordSchema, { currentPassword: "x", newPassword: "short" })).toBe(false);
  });
});

// ─── Courses ────────────────────────────────────────────────────────────────
describe("courseCreateSchema", () => {
  it("applies defaults and accepts a valid course", () => {
    const parsed = courseCreateSchema.parse({ slug: "intro-course", title: "T", excerpt: "E" });
    expect(parsed.visibility).toBe("DRAFT");
    expect(parsed.level).toBe("MOI_CAP");
    expect(parsed.tags).toEqual([]);
    expect(parsed.outcomes).toEqual([]);
  });
  it("rejects a non-slug and an over-long outcome list", () => {
    expect(ok(courseCreateSchema, { slug: "Not Slug", title: "T", excerpt: "E" })).toBe(false);
    expect(
      ok(courseCreateSchema, {
        slug: "s",
        title: "T",
        excerpt: "E",
        outcomes: Array(13).fill("x"),
      }),
    ).toBe(false);
  });
  it("courseUpdateSchema is fully partial", () => {
    expect(ok(courseUpdateSchema, {})).toBe(true);
    expect(ok(courseUpdateSchema, { title: "New" })).toBe(true);
  });

  // `/courses/category/*` và `/courses/level/*` là segment TĨNH; Next.js ưu tiên
  // chúng hơn `[slug]`, nên một khoá học mang đúng tên ấy sẽ vĩnh viễn không mở
  // được. Chặn từ lúc đặt tên chứ không phải lúc người dùng báo 404.
  it.each(RESERVED_COURSE_SLUGS)("rejects the reserved slug %s", (reserved) => {
    expect(ok(courseCreateSchema, { slug: reserved, title: "T", excerpt: "E" })).toBe(false);
  });

  it("still accepts a slug that merely CONTAINS a reserved word", () => {
    expect(ok(courseCreateSchema, { slug: "category-theory", title: "T", excerpt: "E" })).toBe(
      true,
    );
    expect(ok(courseCreateSchema, { slug: "level-up", title: "T", excerpt: "E" })).toBe(true);
  });

  it("blocks the reserved slug on UPDATE too — renaming is the same trap", () => {
    expect(ok(courseUpdateSchema, { slug: "category" })).toBe(false);
  });
});

/**
 * An update schema built from a create shape must not carry the create
 * defaults: `.partial()` does NOT strip `.default()`, so zod fills an absent
 * field in anyway, and the routes pass the parsed object straight to
 * `prisma.*.update` — a default there is a silent overwrite of data the caller
 * never mentioned. See `withoutDefaults` in validation.ts (D-279).
 */
describe("update schemas inject no defaults", () => {
  it("a title-only course PATCH writes the title and nothing else", () => {
    // The regression this guards: `visibility` defaulting to DRAFT here
    // unpublishes a live course; tags/outcomes default to [] and wipe them.
    expect(courseUpdateSchema.parse({ title: "New" })).toEqual({ title: "New" });
    expect(courseUpdateSchema.parse({})).toEqual({});
  });

  it("a title-only lesson PATCH does not reset the lesson's type", () => {
    // `type` defaulting to READING here turns a VIDEO/AUDIO/QUIZ lesson into a
    // reading lesson, and `optional` defaulting to false makes an optional
    // lesson required again.
    expect(lessonUpdateSchema.parse({ title: "New" })).toEqual({ title: "New" });
    expect(lessonUpdateSchema.parse({})).toEqual({});
  });

  it("a title-only live-session PATCH does not reset its duration", () => {
    expect(liveSessionUpdateSchema.parse({ title: "Standup" })).toEqual({ title: "Standup" });
  });

  // The create schemas must keep their defaults — POST relies on them.
  it("leaves the create schemas' defaults alone", () => {
    const lesson = lessonCreateSchema.parse({ title: "L" });
    expect(lesson.type).toBe("READING");
    expect(lesson.optional).toBe(false);
    expect(
      liveSessionSchema.parse({ title: "S", url: "https://x.com", startsAt: "2026-08-01" }),
    ).toHaveProperty("durationMinutes", 60);
  });
});

describe("seriesCreateSchema / courseInviteSchema", () => {
  it("series requires a title", () => {
    expect(ok(seriesCreateSchema, { title: "S" })).toBe(true);
    expect(ok(seriesCreateSchema, { title: "" })).toBe(false);
  });
  it("invite lowercases and validates the email", () => {
    expect(courseInviteSchema.parse({ email: "USER@X.COM" }).email).toBe("user@x.com");
    expect(ok(courseInviteSchema, { email: "nope" })).toBe(false);
  });
});

describe("moduleCreateSchema / sectionCreateSchema", () => {
  it("module coerces dates and allows a null password", () => {
    const p = moduleCreateSchema.parse({ title: "M", availableFrom: "2026-07-01", password: null });
    expect(p.availableFrom).toBeInstanceOf(Date);
  });
  it("section requires a title", () => {
    expect(ok(sectionCreateSchema, { title: "S" })).toBe(true);
    expect(ok(sectionCreateSchema, {})).toBe(false);
  });
  it("rejects an inverted availableFrom/availableUntil window (create)", () => {
    expect(
      ok(moduleCreateSchema, {
        title: "M",
        availableFrom: "2026-07-10",
        availableUntil: "2026-07-01",
      }),
    ).toBe(false);
  });
  it("rejects an inverted availableFrom/availableUntil window (update)", () => {
    expect(
      ok(moduleUpdateSchema, {
        availableFrom: "2026-07-10",
        availableUntil: "2026-07-01",
      }),
    ).toBe(false);
  });
  it("allows availableFrom/availableUntil when only one is set, or from <= until", () => {
    expect(ok(moduleUpdateSchema, { availableFrom: "2026-07-01" })).toBe(true);
    expect(ok(moduleUpdateSchema, { availableUntil: "2026-07-01" })).toBe(true);
    expect(
      ok(moduleUpdateSchema, { availableFrom: "2026-07-01", availableUntil: "2026-07-01" }),
    ).toBe(true);
  });
});

describe("lessonCreateSchema", () => {
  it("defaults type to READING and validates videoUrl", () => {
    expect(lessonCreateSchema.parse({ title: "L" }).type).toBe("READING");
    expect(ok(lessonCreateSchema, { title: "L", videoUrl: "https://x.com/v" })).toBe(true);
    expect(ok(lessonCreateSchema, { title: "L", videoUrl: "noturl" })).toBe(false);
  });
  it("rejects a non-positive estimatedMinutes", () => {
    expect(ok(lessonCreateSchema, { title: "L", estimatedMinutes: 0 })).toBe(false);
  });
});

describe("lessonContentSchema / lessonProgressSchema / moduleUnlockSchema", () => {
  it("lessonContent accepts a ProseMirror doc root", () => {
    expect(ok(lessonContentSchema, { content: { type: "doc", content: [] } })).toBe(true);
    expect(ok(lessonContentSchema, { content: { type: "doc" } })).toBe(true);
  });
  it("lessonContent keeps unknown keys on the doc (passthrough)", () => {
    const parsed = lessonContentSchema.parse({
      content: { type: "doc", content: [], customKey: "kept" },
    });
    expect((parsed.content as Record<string, unknown>).customKey).toBe("kept");
  });
  it("lessonContent rejects a payload whose root is not a doc", () => {
    expect(ok(lessonContentSchema, { content: "x" })).toBe(false);
    expect(ok(lessonContentSchema, { content: null })).toBe(false);
    expect(ok(lessonContentSchema, { content: { type: "paragraph" } })).toBe(false);
    expect(ok(lessonContentSchema, {})).toBe(false);
  });
  it("progress bounds score 0–100 and defaults status", () => {
    expect(lessonProgressSchema.parse({}).status).toBe("COMPLETED");
    expect(ok(lessonProgressSchema, { score: 101 })).toBe(false);
  });
  it("unlock requires a password", () => {
    expect(ok(moduleUnlockSchema, { password: "" })).toBe(false);
  });
});

describe("courseSettingSchema", () => {
  it("bounds fontScale and validates enums", () => {
    expect(ok(courseSettingSchema, { fontScale: 100, contentWidth: "wide" })).toBe(true);
    expect(ok(courseSettingSchema, { fontScale: 200 })).toBe(false);
    expect(ok(courseSettingSchema, { contentWidth: "gigantic" })).toBe(false);
  });
});

// The content background is a COURSE field (2026-07-28), not a learner setting.
describe("course background fields", () => {
  it("validates bgType/bgColor/bgImage on the course schema", () => {
    expect(ok(courseUpdateSchema, { bgType: "color", bgColor: "#ffffff" })).toBe(true);
    expect(ok(courseUpdateSchema, { bgType: "none", bgColor: null, bgImage: null })).toBe(true);
    expect(ok(courseUpdateSchema, { bgType: "gradient" })).toBe(false);
    expect(ok(courseUpdateSchema, { bgImage: "not-a-url" })).toBe(false);
    expect(ok(courseUpdateSchema, { bgImage: "https://cdn.example.com/b.png" })).toBe(true);
  });
});

// ─── Quiz + chart ─────────────────────────────────────────────────────────────
const pieChart = {
  kind: "PIE" as const,
  tasks: { values: true, labels: true },
  series: [
    { label: "A", values: [40] },
    { label: "B", values: [60] },
  ],
};

describe("questionDataSchema — chart rules", () => {
  it("accepts a well-formed PIE chart", () => {
    expect(ok(questionDataSchema, { chart: pieChart })).toBe(true);
  });
  it("rejects a PIE that does not sum to 100", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          ...pieChart,
          series: [
            { label: "A", values: [40] },
            { label: "B", values: [40] },
          ],
        },
      }),
    ).toBe(false);
  });
  it("rejects when no task is enabled", () => {
    expect(
      ok(questionDataSchema, { chart: { ...pieChart, tasks: { values: false, labels: false } } }),
    ).toBe(false);
  });
  it("rejects duplicate labels across series and distractors", () => {
    expect(ok(questionDataSchema, { chart: { ...pieChart, distractors: ["A"] } })).toBe(false);
  });
  it("validates an AREA chart's per-column sum and xLabel count", () => {
    const area = {
      kind: "AREA" as const,
      tasks: { values: true, labels: false },
      xLabels: ["2020", "2021"],
      series: [
        { label: "A", values: [50, 30] },
        { label: "B", values: [50, 70] },
      ],
    };
    expect(ok(questionDataSchema, { chart: area })).toBe(true);
    // break a column sum
    expect(
      ok(questionDataSchema, {
        chart: {
          ...area,
          series: [
            { label: "A", values: [50, 30] },
            { label: "B", values: [50, 40] },
          ],
        },
      }),
    ).toBe(false);
  });
  it("accepts blanks and matching-pairs payloads", () => {
    expect(ok(questionDataSchema, { blanks: [{ accept: ["x"] }] })).toBe(true);
    expect(
      ok(questionDataSchema, {
        pairs: [
          { left: "a", right: "1" },
          { left: "b", right: "2" },
        ],
      }),
    ).toBe(true);
  });
});

describe("quizSchema — question type rules", () => {
  const single = {
    prompt: "Q",
    type: "SINGLE_CHOICE",
    options: [{ text: "a", isCorrect: true }, { text: "b" }],
  };

  it("accepts a valid single-choice quiz with defaults", () => {
    const p = quizSchema.parse({ questions: [single] });
    expect(p.passingScore).toBe(70);
    expect(p.required).toBe(true);
  });
  it("keeps optional id on question and option when valid, and omits when absent", () => {
    const p = quizSchema.parse({
      questions: [
        {
          id: "q-123",
          prompt: "Q",
          type: "SINGLE_CHOICE",
          options: [
            { id: "opt-1", text: "a", isCorrect: true },
            { text: "b", isCorrect: false },
          ],
        },
      ],
    });
    expect(p.questions[0].id).toBe("q-123");
    expect(p.questions[0].options[0].id).toBe("opt-1");
    expect(p.questions[0].options[1].id).toBeUndefined();
  });
  it("rejects question or option id over 64 chars or empty", () => {
    const tooLong = "x".repeat(65);
    expect(
      ok(quizSchema, {
        questions: [{ ...single, id: tooLong }],
      }),
    ).toBe(false);
    expect(
      ok(quizSchema, {
        questions: [
          {
            prompt: "Q",
            type: "SINGLE_CHOICE",
            options: [{ id: tooLong, text: "a", isCorrect: true }, { text: "b" }],
          },
        ],
      }),
    ).toBe(false);
    expect(
      ok(quizSchema, {
        questions: [{ ...single, id: "   " }],
      }),
    ).toBe(false);
  });
  it("strips id on GROUP child options and bank question options", () => {
    const groupParsed = quizSchema.parse({
      questions: [
        {
          prompt: "Group",
          type: "GROUP",
          data: {
            group: {
              children: [
                {
                  id: "ch1",
                  type: "SINGLE_CHOICE",
                  prompt: "Child Q",
                  options: [
                    { id: "opt-should-strip", text: "A", isCorrect: true },
                    { id: "opt-should-strip-2", text: "B", isCorrect: false },
                  ],
                },
              ],
            },
          },
        },
      ],
    });
    const childOpts = groupParsed.questions[0].data!.group!.children[0].options;
    expect(childOpts[0]).not.toHaveProperty("id");
    expect(childOpts[1]).not.toHaveProperty("id");

    const bankParsed = bankQuestionCreateSchema.parse({
      prompt: "Bank Q",
      type: "SINGLE_CHOICE",
      options: [
        { id: "bank-opt-strip", text: "A", isCorrect: true },
        { text: "B", isCorrect: false },
      ],
    });
    expect(bankParsed.options[0]).not.toHaveProperty("id");
  });
  it("requires at least one question", () => {
    expect(ok(quizSchema, { questions: [] })).toBe(false);
  });
  it("rejects a choice question with fewer than 2 options", () => {
    expect(
      ok(quizSchema, {
        questions: [{ prompt: "Q", type: "SINGLE_CHOICE", options: [{ text: "a" }] }],
      }),
    ).toBe(false);
  });
  it("enforces FILL_BLANK marker/blank alignment", () => {
    expect(
      ok(quizSchema, {
        questions: [
          {
            prompt: "The <1> is <2>.",
            type: "FILL_BLANK",
            data: { blanks: [{ accept: ["a"] }, { accept: ["b"] }] },
          },
        ],
      }),
    ).toBe(true);
    expect(
      ok(quizSchema, {
        questions: [
          { prompt: "No markers", type: "FILL_BLANK", data: { blanks: [{ accept: ["a"] }] } },
        ],
      }),
    ).toBe(false);
  });
  it("rejects a FILL_BLANK question with no blanks at all", () => {
    expect(
      ok(quizSchema, { questions: [{ prompt: "The <1>.", type: "FILL_BLANK", data: {} }] }),
    ).toBe(false);
  });
  it("rejects a GROUP whose FILL_BLANK child has no blanks", () => {
    expect(
      ok(quizSchema, {
        questions: [
          {
            prompt: "Group",
            type: "GROUP",
            data: {
              group: {
                children: [
                  { id: "ch1", prompt: "child <1>", type: "FILL_BLANK", data: { blanks: [] } },
                ],
              },
            },
          },
        ],
      }),
    ).toBe(false);
  });
  it("requires 2+ pairs for MATCHING and a chart for CHART", () => {
    expect(
      ok(quizSchema, {
        questions: [
          { prompt: "Q", type: "MATCHING", data: { pairs: [{ left: "a", right: "1" }] } },
        ],
      }),
    ).toBe(false);
    expect(ok(quizSchema, { questions: [{ prompt: "Q", type: "CHART", data: {} }] })).toBe(false);
    expect(
      ok(quizSchema, { questions: [{ prompt: "Q", type: "CHART", data: { chart: pieChart } }] }),
    ).toBe(true);
  });
  it("enforces media both-or-neither on an option", () => {
    expect(
      ok(quizSchema, {
        questions: [
          {
            prompt: "Q",
            type: "SINGLE_CHOICE",
            options: [{ text: "a", isCorrect: true, mediaUrl: "https://x/i.png" }, { text: "b" }],
          },
        ],
      }),
    ).toBe(false);
  });
});

describe("quizSubmitSchema / quizCheckSchema", () => {
  it("submit maps question id → string array", () => {
    expect(ok(quizSubmitSchema, { answers: { q1: ["o1"] } })).toBe(true);
    expect(ok(quizSubmitSchema, { answers: { q1: "o1" } })).toBe(false);
  });
  it("submit accepts an in-range durationSeconds and rejects garbage (D-225)", () => {
    expect(ok(quizSubmitSchema, { answers: { q1: ["o1"] }, durationSeconds: 0 })).toBe(true);
    expect(ok(quizSubmitSchema, { answers: { q1: ["o1"] }, durationSeconds: 3600 })).toBe(true);
    expect(ok(quizSubmitSchema, { answers: { q1: ["o1"] }, durationSeconds: -1 })).toBe(false);
    expect(ok(quizSubmitSchema, { answers: { q1: ["o1"] }, durationSeconds: 100_000 })).toBe(false);
    expect(ok(quizSubmitSchema, { answers: { q1: ["o1"] }, durationSeconds: 1.5 })).toBe(false);
  });
  it("check requires questionId and caps answers at 50", () => {
    expect(ok(quizCheckSchema, { questionId: "q1", answers: ["a"] })).toBe(true);
    expect(ok(quizCheckSchema, { questionId: "", answers: [] })).toBe(false);
    expect(ok(quizCheckSchema, { questionId: "q1", answers: Array(51).fill("a") })).toBe(false);
  });
});

describe("bankQuestion schemas", () => {
  it("create enforces the type-specific answer rules", () => {
    expect(
      ok(bankQuestionCreateSchema, {
        prompt: "Q",
        type: "SINGLE_CHOICE",
        options: [{ text: "a", isCorrect: true }, { text: "b" }],
      }),
    ).toBe(true);
    expect(
      ok(bankQuestionCreateSchema, {
        prompt: "Q",
        type: "SINGLE_CHOICE",
        options: [{ text: "a" }],
      }),
    ).toBe(false);
  });
  it("update strips defaults so partial PATCH carries only sent keys", () => {
    expect(bankQuestionUpdateSchema.parse({ prompt: "x" })).toEqual({ prompt: "x" });
  });
  it("update accepts null explanation to clear, and rejects empty string", () => {
    expect(bankQuestionUpdateSchema.parse({ explanation: null })).toEqual({ explanation: null });
    expect(ok(bankQuestionUpdateSchema, { explanation: "" })).toBe(false);
  });
  it("update accepts bare type change at schema level (merged check runs in route)", () => {
    expect(bankQuestionUpdateSchema.parse({ type: "MATCHING" })).toEqual({ type: "MATCHING" });
  });
  it("assertBankAnswerShape validates merged answer shapes and throws ZodError on invalid", () => {
    expect(() =>
      assertBankAnswerShape({
        type: "MATCHING",
        data: { pairs: [{ left: "a", right: "1" }] },
        options: [],
      }),
    ).toThrow();
    expect(() =>
      assertBankAnswerShape({ type: "SINGLE_CHOICE", options: [{ text: "a" }] }),
    ).toThrow();
    expect(() =>
      assertBankAnswerShape({
        type: "SINGLE_CHOICE",
        options: [{ text: "a", isCorrect: true }, { text: "b" }],
      }),
    ).not.toThrow();
    expect(() =>
      assertBankAnswerShape({
        type: "FILL_BLANK",
        data: { blanks: [{ accept: ["ans"] }] },
        options: [],
      }),
    ).not.toThrow();
  });
  it("create rejects each non-choice type whose type-specific data is missing", () => {
    const base = { prompt: "Q", options: [] as unknown[] };
    expect(ok(bankQuestionCreateSchema, { ...base, type: "FILL_BLANK", data: {} })).toBe(false);
    expect(ok(bankQuestionCreateSchema, { ...base, type: "MATCHING", data: {} })).toBe(false);
    expect(ok(bankQuestionCreateSchema, { ...base, type: "CHART", data: {} })).toBe(false);
    expect(ok(bankQuestionCreateSchema, { ...base, type: "CLASSIFICATION", data: {} })).toBe(false);
    expect(ok(bankQuestionCreateSchema, { ...base, type: "GROUP", data: {} })).toBe(false);
  });
});

describe("bankListQuerySchema / fromBankSchema", () => {
  it("coerces page/pageSize with defaults", () => {
    const p = bankListQuerySchema.parse({});
    expect(p.page).toBe(1);
    expect(p.pageSize).toBe(20);
    expect(bankListQuerySchema.parse({ page: "3" }).page).toBe(3);
  });
  it("fromBank needs at least one id", () => {
    expect(ok(fromBankSchema, { bankQuestionIds: ["b1"] })).toBe(true);
    expect(ok(fromBankSchema, { bankQuestionIds: [] })).toBe(false);
  });
});

// ─── Assignments ────────────────────────────────────────────────────────────
describe("assignmentSchema", () => {
  it("accepts a config with a rubric and defaults", () => {
    const p = assignmentSchema.parse({ submissionTypes: ["TEXT"] });
    expect(p.maxPoints).toBe(100);
    expect(p.allowLate).toBe(true);
    expect(
      ok(assignmentSchema, {
        submissionTypes: ["FILE"],
        rubric: { criteria: [{ title: "Clarity", maxPoints: 50 }] },
      }),
    ).toBe(true);
  });
  it("requires at least one submission type", () => {
    expect(ok(assignmentSchema, { submissionTypes: [] })).toBe(false);
  });

  const choiceQuestion = {
    id: "q1",
    prompt: "Hà nên chọn cách nào?",
    inputKind: "CHOICE",
    maxPoints: 100,
    context: "Tình huống",
    hint: "Gợi ý",
    minChars: 10,
    maxChars: 400,
    choice: {
      multiple: false,
      options: [
        { id: "o1", text: "Cách 1", description: "Leo liên tục" },
        { id: "o2", text: "Cách 2" },
      ],
      allowOther: true,
      otherLabel: "",
      explainLabel: "Vì sao?",
    },
  };
  const withQ = (q: Record<string, unknown>) => ({
    submissionTypes: ["TEXT"],
    questions: [q],
  });

  it("T-08: keeps every new field of a CHOICE question after parse (zod strips unknown keys)", () => {
    const p = assignmentSchema.parse(withQ(choiceQuestion));
    expect(p.questions?.[0]).toEqual(choiceQuestion);
  });

  it("T-09: rejects malformed CHOICE questions", () => {
    const { choice, ...noChoice } = choiceQuestion;
    expect(ok(assignmentSchema, withQ(noChoice))).toBe(false);
    expect(ok(assignmentSchema, withQ({ ...choiceQuestion, inputKind: "SHORT" }))).toBe(false);
    expect(
      ok(
        assignmentSchema,
        withQ({ ...choiceQuestion, choice: { ...choice, options: [choice.options[0]] } }),
      ),
    ).toBe(false);
    expect(
      ok(
        assignmentSchema,
        withQ({
          ...choiceQuestion,
          choice: {
            ...choice,
            options: Array.from({ length: 13 }, (_, i) => ({ id: `o${i}`, text: `T${i}` })),
          },
        }),
      ),
    ).toBe(false);
    expect(
      ok(
        assignmentSchema,
        withQ({
          ...choiceQuestion,
          choice: { ...choice, options: [{ id: "o1", text: " " }, choice.options[1]] },
        }),
      ),
    ).toBe(false);
    expect(
      ok(
        assignmentSchema,
        withQ({
          ...choiceQuestion,
          choice: { ...choice, options: [choice.options[0], { id: "o1", text: "X" }] },
        }),
      ),
    ).toBe(false);
    expect(ok(assignmentSchema, withQ({ ...choiceQuestion, minChars: 50, maxChars: 10 }))).toBe(
      false,
    );
    expect(
      ok(assignmentSchema, withQ({ ...choiceQuestion, choice: { ...choice, explainLabel: "  " } })),
    ).toBe(false);
  });

  it("review #4: a CHOICE explanation limit cannot exceed what the server accepts", () => {
    // sanitizeAnswer refuses an explanation over MAX_CHOICE_TEXT_CHARS (10000),
    // so a higher teacher limit would promise room the submit route then 400s.
    expect(ok(assignmentSchema, withQ({ ...choiceQuestion, maxChars: 10001 }))).toBe(false);
    expect(
      ok(assignmentSchema, withQ({ ...choiceQuestion, minChars: 10001, maxChars: undefined })),
    ).toBe(false);
    expect(ok(assignmentSchema, withQ({ ...choiceQuestion, maxChars: 10000 }))).toBe(true);
  });

  it("review #4: the cap applies only where it bites — SHORT/LONG and box-less CHOICE keep 20000", () => {
    const { choice } = choiceQuestion;
    const { explainLabel: _off, ...noBox } = choice;
    expect(
      ok(
        assignmentSchema,
        withQ({ id: "q1", prompt: "P", inputKind: "SHORT", maxPoints: 1, maxChars: 15000 }),
      ),
    ).toBe(true);
    expect(ok(assignmentSchema, withQ({ ...choiceQuestion, choice: noBox, maxChars: 15000 }))).toBe(
      true,
    );
  });

  it("T-09: the old minWords > maxWords rule still fires", () => {
    expect(
      ok(
        assignmentSchema,
        withQ({
          id: "q1",
          prompt: "P",
          inputKind: "SHORT",
          maxPoints: 1,
          minWords: 9,
          maxWords: 2,
        }),
      ),
    ).toBe(false);
  });
});

describe("submissionCreateSchema / gradebookQuerySchema / submissionGradeSchema", () => {
  it("submission defaults attachments to []", () => {
    expect(submissionCreateSchema.parse({}).attachments).toEqual([]);
  });
  it("gradebook query coerces defaults", () => {
    expect(gradebookQuerySchema.parse({}).pageSize).toBe(20);
  });
  it("grade requires a non-negative integer and defaults status", () => {
    expect(submissionGradeSchema.parse({ grade: 80 }).status).toBe("GRADED");
    expect(ok(submissionGradeSchema, { grade: -1 })).toBe(false);
  });
  it("allows RETURNED without grade and rejects GRADED without grade on path ['grade']", () => {
    expect(submissionGradeSchema.parse({ status: "RETURNED" })).toEqual({ status: "RETURNED" });
    expect(submissionGradeSchema.parse({ status: "RETURNED", grade: null })).toEqual({
      status: "RETURNED",
      grade: null,
    });
    const res = submissionGradeSchema.safeParse({ status: "GRADED" });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues[0].path).toEqual(["grade"]);
    }
    const resNull = submissionGradeSchema.safeParse({ status: "GRADED", grade: null });
    expect(resNull.success).toBe(false);
    if (!resNull.success) {
      expect(resNull.error.issues[0].path).toEqual(["grade"]);
    }
  });
});

// ─── Discussion & notes ───────────────────────────────────────────────────────
describe("discussionMessageSchema", () => {
  it("requires a body or an image", () => {
    expect(ok(discussionMessageSchema, { body: "hi" })).toBe(true);
    expect(ok(discussionMessageSchema, { imageUrl: "https://x/i.png" })).toBe(true);
    expect(ok(discussionMessageSchema, { body: "   " })).toBe(false);
  });
});

describe("lessonNoteCreateSchema", () => {
  it("accepts a highlight (anchor) with a color", () => {
    expect(ok(lessonNoteCreateSchema, { anchor: { exact: "quoted text" }, color: "yellow" })).toBe(
      true,
    );
  });
  it("accepts a video note (timestamp + body)", () => {
    expect(ok(lessonNoteCreateSchema, { timestampSec: 30, body: "note" })).toBe(true);
  });
  it("rejects anchor + timestamp together", () => {
    expect(ok(lessonNoteCreateSchema, { anchor: { exact: "x" }, timestampSec: 5 })).toBe(false);
  });
  it("rejects a bodiless note with no anchor, and a color without an anchor", () => {
    expect(ok(lessonNoteCreateSchema, { body: "" })).toBe(false);
    expect(ok(lessonNoteCreateSchema, { body: "hi", color: "blue" })).toBe(false);
  });
});

describe("lessonNoteUpdateSchema", () => {
  it("requires at least one field", () => {
    expect(ok(lessonNoteUpdateSchema, { body: "new" })).toBe(true);
    expect(ok(lessonNoteUpdateSchema, {})).toBe(false);
  });
});

// ─── Notifications & class comms ───────────────────────────────────────────────
describe("notification schemas", () => {
  it("uses i18n keys for required broadcast fields", () => {
    const result = notificationBroadcastSchema.safeParse({
      type: "SYSTEM",
      title: "",
      body: "",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message)).toEqual(
        expect.arrayContaining([
          "errors.field.broadcastTitleRequired",
          "errors.field.broadcastBodyRequired",
        ]),
      );
    }
  });

  it("broadcast enforces an internal ctaUrl path", () => {
    expect(
      ok(notificationBroadcastSchema, {
        type: "SYSTEM",
        title: "T",
        body: "B",
        ctaUrl: "/courses",
      }),
    ).toBe(true);
    expect(
      ok(notificationBroadcastSchema, {
        type: "SYSTEM",
        title: "T",
        body: "B",
        ctaUrl: "https://evil.com",
      }),
    ).toBe(false);
  });
  it("preference is a boolean opt-in", () => {
    expect(ok(notificationPreferenceSchema, { marketingOptIn: true })).toBe(true);
    expect(ok(notificationPreferenceSchema, {})).toBe(false);
  });
  it("query coerces limit with a default", () => {
    expect(notificationQuerySchema.parse({}).limit).toBe(20);
  });
});

describe("adminGrantSeatsSchema", () => {
  const messageFor = (input: unknown) => {
    const result = adminGrantSeatsSchema.safeParse(input);
    return result.success ? null : result.error.issues[0]?.message;
  };

  it("uses an i18n key when the grant reason is blank", () => {
    expect(messageFor({ seats: 1, days: 30, reason: "" })).toBe("errors.field.seatReasonRequired");
  });

  /**
   * The seats/days inputs are `type="number"` with no `max` attribute, so the
   * ceilings are reachable from the UI. A raw zod string ("Too big: expected
   * number to be <=10000") fails the key-shape test in `serverErrorText` and
   * degrades to "Invalid data." under the box — the ceiling reason is lost.
   */
  it("uses i18n keys for both ends of the seats range", () => {
    expect(messageFor({ seats: -1, days: 30, reason: "ok" })).toBe("errors.field.seatsRange");
    expect(messageFor({ seats: 10001, days: 30, reason: "ok" })).toBe("errors.field.seatsRange");
  });

  it("uses i18n keys for both ends of the days range", () => {
    expect(messageFor({ seats: 1, days: 0, reason: "ok" })).toBe("errors.field.daysRange");
    expect(messageFor({ seats: 1, days: 3651, reason: "ok" })).toBe("errors.field.daysRange");
  });

  it("uses an i18n key for an over-long reason", () => {
    expect(messageFor({ seats: 1, days: 30, reason: "x".repeat(501) })).toBe(
      "errors.field.reasonTooLong",
    );
  });

  it("accepts the exact boundaries", () => {
    expect(messageFor({ seats: 0, days: 1, reason: "revoke" })).toBeNull();
    expect(messageFor({ seats: 10000, days: 3650, reason: "max grant" })).toBeNull();
  });
});

describe("adminUpdateUserSchema — i18n keys, not zod prose", () => {
  const messageFor = (input: unknown) => {
    const result = adminUpdateUserSchema.safeParse(input);
    return result.success ? null : result.error.issues[0]?.message;
  };

  it("keys the email-format error so the email box can explain itself", () => {
    expect(messageFor({ email: "not-an-email" })).toBe("errors.field.emailInvalid");
  });

  it("keys the blank-name and over-long-name errors", () => {
    expect(messageFor({ name: "" })).toBe("errors.field.required");
    expect(messageFor({ name: "x".repeat(121) })).toBe("errors.field.nameTooLong");
  });

  it("flattens onto the field name the form registers", () => {
    const result = adminUpdateUserSchema.safeParse({ email: "nope" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path.join(".")).toBe("email");
  });
});

describe("courseAnnouncementSchema / co-teacher / live session", () => {
  it("announcement defaults sendEmail false and requires classId (S6a)", () => {
    expect(
      courseAnnouncementSchema.parse({ title: "T", body: "B", classId: "cls1" }).sendEmail,
    ).toBe(false);
    expect(() => courseAnnouncementSchema.parse({ title: "T", body: "B" })).toThrow();
  });
  it("co-teacher invite lowercases the email", () => {
    expect(coTeacherInviteSchema.parse({ email: "A@B.COM" }).email).toBe("a@b.com");
  });
  it("teacher invite response is accept/decline", () => {
    expect(ok(teacherInviteRespondSchema, { action: "accept" })).toBe(true);
    expect(ok(teacherInviteRespondSchema, { action: "maybe" })).toBe(false);
  });
  it("live session requires an https url and defaults duration", () => {
    const p = liveSessionSchema.parse({
      title: "T",
      url: "https://meet/x",
      startsAt: "2026-08-01",
    });
    expect(p.durationMinutes).toBe(60);
    expect(
      ok(liveSessionSchema, { title: "T", url: "http://meet/x", startsAt: "2026-08-01" }),
    ).toBe(false);
  });
});

// ─── Payments & discounts ───────────────────────────────────────────────────
describe("checkoutSchema / downgradeSchema", () => {
  it("checkout validates interval + provider enums", () => {
    expect(ok(checkoutSchema, { planKey: "premium", interval: "MONTH", provider: "VIETQR" })).toBe(
      true,
    );
    expect(ok(checkoutSchema, { planKey: "premium", interval: "WEEK", provider: "VIETQR" })).toBe(
      false,
    );
  });
  it("downgrade needs a planKey", () => {
    expect(ok(downgradeSchema, { planKey: "free" })).toBe(true);
  });
  it("checkout, discountValidatePreview, and downgrade bound planKey to [a-z0-9_]{1,64}", () => {
    const badKeys = ["", "A", "pre mium", "x".repeat(65), "../free"];
    const goodKeys = ["free", "premium", "plan_2"];
    for (const planKey of badKeys) {
      expect(ok(checkoutSchema, { planKey, interval: "MONTH", provider: "VIETQR" })).toBe(false);
      expect(ok(discountValidatePreviewSchema, { code: "X", planKey, interval: "MONTH" })).toBe(
        false,
      );
      expect(ok(downgradeSchema, { planKey })).toBe(false);
    }
    for (const planKey of goodKeys) {
      expect(ok(checkoutSchema, { planKey, interval: "MONTH", provider: "VIETQR" })).toBe(true);
      expect(ok(discountValidatePreviewSchema, { code: "X", planKey, interval: "MONTH" })).toBe(
        true,
      );
      expect(ok(downgradeSchema, { planKey })).toBe(true);
    }
  });
});

describe("discount schemas + cross-field rules", () => {
  const base = { code: "SUMMER24", name: "Summer", type: "PERCENT" as const, value: 20 };
  it("accepts a valid PERCENT code", () => {
    expect(ok(discountCreateSchema, base)).toBe(true);
  });
  it("rejects a bad code format", () => {
    expect(ok(discountCreateSchema, { ...base, code: "!!" })).toBe(false);
  });
  it("rejects PERCENT value > 99", () => {
    expect(ok(discountCreateSchema, { ...base, value: 150 })).toBe(false);
  });
  it("rejects maxDiscountAmount on a FIXED discount", () => {
    expect(ok(discountCreateSchema, { ...base, type: "FIXED", maxDiscountAmount: 1000 })).toBe(
      false,
    );
  });
  it("rejects an endsAt at or before startsAt with an i18n key (not English prose)", () => {
    const parsed = discountCreateSchema.safeParse({
      ...base,
      startsAt: "2026-08-01",
      endsAt: "2026-07-01",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.some((i) => i.message === "errors.field.endsAtAfterStarts")).toBe(
        true,
      );
    }
  });
  it("rejects maxDiscountAmount on FIXED with an i18n key", () => {
    const parsed = discountCreateSchema.safeParse({
      ...base,
      type: "FIXED",
      maxDiscountAmount: 1000,
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((i) => i.message === "errors.field.maxDiscountPercentOnly"),
      ).toBe(true);
    }
  });
  it("update is partial but still checks the rules", () => {
    expect(ok(discountUpdateSchema, { value: 10 })).toBe(true);
    expect(ok(discountUpdateSchema, { type: "PERCENT", value: 150 })).toBe(false);
  });
  it("consistency schema checks a merged row", () => {
    expect(
      ok(discountConsistencySchema, {
        kind: "CODE",
        code: "SUMMER24",
        type: "PERCENT",
        value: 20,
        maxDiscountAmount: null,
        startsAt: null,
        endsAt: null,
      }),
    ).toBe(true);
  });
  it("accepts an AUTO campaign without a code, rejects one with a code (D-160)", () => {
    const auto = { kind: "AUTO" as const, name: "Hè 2026", type: "PERCENT" as const, value: 20 };
    expect(ok(discountCreateSchema, auto)).toBe(true);
    expect(ok(discountCreateSchema, { ...auto, code: "SUMMER24" })).toBe(false);
    // A CODE with no code is rejected.
    expect(ok(discountCreateSchema, { kind: "CODE", name: "x", type: "PERCENT", value: 20 })).toBe(
      false,
    );
  });
  it("validate-preview needs code + plan + interval", () => {
    expect(
      ok(discountValidatePreviewSchema, { code: "X", planKey: "premium", interval: "MONTH" }),
    ).toBe(true);
  });
});

describe("vietqrWebhookSchema", () => {
  it("requires package_name and text", () => {
    expect(ok(vietqrWebhookSchema, { package_name: "com.bank", text: "credited" })).toBe(true);
    expect(ok(vietqrWebhookSchema, { text: "x" })).toBe(false);
  });
});

// ─── Admin ────────────────────────────────────────────────────────────────────
describe("admin query + user schemas", () => {
  it("orders query preprocesses empty status to undefined", () => {
    const p = adminOrdersQuerySchema.parse({ status: "" });
    expect(p.status).toBeUndefined();
    expect(p.page).toBe(1);
    // Unknown values are stripped (not rejected) so old bookmarks don't 400.
    const bogus = adminOrdersQuerySchema.parse({ status: "BOGUS" });
    expect(bogus.status).toBeUndefined();
  });
  it("set-role limits to student/teacher", () => {
    expect(ok(adminSetRoleSchema, { role: "student" })).toBe(true);
    expect(ok(adminSetRoleSchema, { role: "admin" })).toBe(false);
  });
  it("update-user is profile-only and never grants a tier", () => {
    expect(ok(adminUpdateUserSchema, { name: "Ngoc" })).toBe(true);
    // A paid tier must always carry an expiry, so it can only be set through
    // adminSetTierSchema (→ grantTierByAdmin). Passing it here is stripped, never
    // written — otherwise we'd reintroduce the perpetual-grant bug.
    expect(adminUpdateUserSchema.parse({ name: "Ngoc", tier: "ultra" })).toEqual({ name: "Ngoc" });
  });
  it("set-tier validates the plan and the grant duration", () => {
    expect(ok(adminSetTierSchema, { tier: "ultra", months: 3 })).toBe(true);
    expect(ok(adminSetTierSchema, { tier: "free" })).toBe(true); // reset needs no duration
    expect(ok(adminSetTierSchema, { tier: "gold", months: 3 })).toBe(false);
    expect(ok(adminSetTierSchema, { tier: "ultra", months: 5 })).toBe(false);
  });
  it("ban duration must be positive when present", () => {
    expect(ok(adminBanSchema, { banExpiresIn: 3600 })).toBe(true);
    expect(ok(adminBanSchema, { banExpiresIn: -1 })).toBe(false);
  });
  it("reset-progress is all-optional", () => {
    expect(ok(adminResetProgressSchema, {})).toBe(true);
  });
});

describe("plan / feature admin schemas", () => {
  it("plan key must be lowercase/underscore and at most 64 chars", () => {
    expect(ok(planCreateSchema, { key: "premium_plan", name: "P", rank: 1 })).toBe(true);
    expect(ok(planCreateSchema, { key: "Premium!", name: "P", rank: 1 })).toBe(false);
    expect(ok(planCreateSchema, { key: "x".repeat(65), name: "P", rank: 1 })).toBe(false);
  });
  it("feature validates valueType enum", () => {
    expect(ok(featureCreateSchema, { key: "f_x", name: "F", valueType: "number" })).toBe(true);
    expect(ok(featureCreateSchema, { key: "f_x", name: "F", valueType: "date" })).toBe(false);
  });
  it("matrix cell set", () => {
    expect(ok(planFeatureSetSchema, { planId: "p1", featureId: "f1", enabled: true })).toBe(true);
    expect(ok(planFeatureSetSchema, { planId: "", featureId: "f1", enabled: true })).toBe(false);
  });
});

// ─── Certificates ─────────────────────────────────────────────────────────────
describe("certificate schemas", () => {
  it("config validates hex colors and is partial", () => {
    expect(ok(certConfigSchema, { enabled: true, accentColor: "#1a2b3c" })).toBe(true);
    expect(ok(certConfigSchema, { accentColor: "blue" })).toBe(false);
    expect(ok(certConfigSchema, {})).toBe(true);
  });
  it("revoke request needs a reason of 3+ chars", () => {
    expect(ok(certRevokeRequestSchema, { certificateId: "c1", reason: "fraudulent" })).toBe(true);
    expect(ok(certRevokeRequestSchema, { certificateId: "c1", reason: "no" })).toBe(false);
  });
  it("reports i18n keys for the issuer fields and the revoke reason", () => {
    const certMessage = (input: unknown) => {
      const result = certConfigSchema.safeParse(input);
      return result.success ? null : result.error.issues[0]?.message;
    };
    expect(certMessage({ issuerName: "x".repeat(121) })).toBe("errors.field.issuerTooLong");
    expect(certMessage({ issuerTitle: "x".repeat(121) })).toBe("errors.field.issuerTooLong");

    const revokeMessage = (input: unknown) => {
      const result = certRevokeRequestSchema.safeParse(input);
      return result.success ? null : result.error.issues[0]?.message;
    };
    expect(revokeMessage({ certificateId: "c1", reason: "no" })).toBe(
      "errors.field.revokeReasonLength",
    );
    expect(revokeMessage({ certificateId: "c1", reason: "x".repeat(1001) })).toBe(
      "errors.field.revokeReasonLength",
    );
  });
  it("revoke resolve is approve/reject", () => {
    expect(ok(certRevokeResolveSchema, { action: "approve" })).toBe(true);
    expect(ok(certRevokeResolveSchema, { action: "delete" })).toBe(false);
  });
});

// ─── Media / chart helper predicates ───────────────────────────────────────────
describe("questionsUseMedia / questionsUseChart", () => {
  it("detects media on question, option, or matching pair", () => {
    expect(questionsUseMedia([{ mediaUrl: "https://x/i.png" }])).toBe(true);
    expect(questionsUseMedia([{ options: [{ mediaUrl: "https://x/i.png" }] }])).toBe(true);
    expect(questionsUseMedia([{ data: { pairs: [{ leftMedia: {} }] } }])).toBe(true);
    expect(questionsUseMedia([{ data: { pairs: [{ rightMedia: {} }] } }])).toBe(true);
    expect(
      questionsUseMedia([
        { data: { classification: { cards: [{ mediaUrl: "https://x/c.png" }] } } },
      ]),
    ).toBe(true);
    expect(questionsUseMedia([{ options: [{ text: "a" } as never] }])).toBe(false);
  });
  it("detects media inside a GROUP question's children", () => {
    expect(
      questionsUseMedia([
        { type: "GROUP", data: { group: { children: [{ mediaUrl: "https://x/g.png" }] } } },
      ]),
    ).toBe(true);
    expect(
      questionsUseMedia([{ type: "GROUP", data: { group: { children: [{ options: [] }] } } }]),
    ).toBe(false);
  });
  it("detects any CHART question", () => {
    expect(questionsUseChart([{ type: "CHART" }])).toBe(true);
    expect(questionsUseChart([{ type: "SINGLE_CHOICE" }])).toBe(false);
  });
  it("detects a top-level CLASSIFICATION and one nested inside a GROUP", () => {
    expect(questionsUseClassification([{ type: "CLASSIFICATION" }])).toBe(true);
    expect(questionsUseClassification([{ type: "SINGLE_CHOICE" }])).toBe(false);
    expect(
      questionsUseClassification([
        { type: "GROUP", data: { group: { children: [{ type: "CLASSIFICATION" }] } } },
      ]),
    ).toBe(true);
    expect(questionsUseClassification([{ type: "GROUP", data: { group: { children: [] } } }])).toBe(
      false,
    );
  });
  it("detects any GROUP question", () => {
    expect(questionsUseGroup([{ type: "GROUP" }])).toBe(true);
    expect(questionsUseGroup([{ type: "SINGLE_CHOICE" }])).toBe(false);
  });
});

// ─── CHART: BAR / AREA branch coverage ─────────────────────────────────────────
describe("questionDataSchema — BAR/AREA edge branches", () => {
  it("rejects a BAR value that exceeds axis.max", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "BAR",
          tasks: { values: true, labels: false },
          axis: { max: 50, unit: "kg" },
          series: [{ label: "A", values: [80] }],
        },
      }),
    ).toBe(false);
  });
  it("accepts a BAR value within axis.max, and within the default max=100 when axis is omitted", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "BAR",
          tasks: { values: true, labels: false },
          axis: { max: 100, unit: "kg" },
          series: [{ label: "A", values: [80] }],
        },
      }),
    ).toBe(true);
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "BAR",
          tasks: { values: true, labels: false },
          series: [{ label: "A", values: [90] }],
        },
      }),
    ).toBe(true);
  });
  it("rejects a BAR series carrying more than 1 value", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "BAR",
          tasks: { values: true, labels: false },
          series: [{ label: "A", values: [10, 20] }],
        },
      }),
    ).toBe(false);
  });
  it("rejects a PIE series that does not carry exactly 1 value", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "PIE",
          tasks: { values: true, labels: false },
          series: [
            { label: "A", values: [40, 10] },
            { label: "B", values: [50] },
          ],
        },
      }),
    ).toBe(false);
  });
  it("rejects a PIE with fewer than 2 series", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "PIE",
          tasks: { values: true, labels: false },
          series: [{ label: "A", values: [100] }],
        },
      }),
    ).toBe(false);
  });
  it("rejects an AREA chart with fewer than 2 series", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "AREA",
          tasks: { values: true, labels: false },
          xLabels: ["2020", "2021"],
          series: [{ label: "A", values: [50, 50] }],
        },
      }),
    ).toBe(false);
  });
  it("rejects an AREA chart with fewer than 2 xLabels", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "AREA",
          tasks: { values: true, labels: false },
          xLabels: ["2020"],
          series: [
            { label: "A", values: [50] },
            { label: "B", values: [50] },
          ],
        },
      }),
    ).toBe(false);
  });
  it("rejects an AREA series whose value count doesn't match the xLabel count", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "AREA",
          tasks: { values: true, labels: false },
          xLabels: ["2020", "2021"],
          series: [
            { label: "A", values: [50] },
            { label: "B", values: [50, 50] },
          ],
        },
      }),
    ).toBe(false);
  });
});

// ─── CLASSIFICATION: cross-field rules ─────────────────────────────────────────
describe("questionDataSchema — classification cross-field rules", () => {
  const validClassification = {
    categories: [
      { id: "x", label: "X" },
      { id: "y", label: "Y" },
    ],
    cards: [
      { id: "c1", text: "1", categoryId: "x" },
      { id: "c2", text: "2", categoryId: "y" },
    ],
  };
  it("accepts a well-formed classification config", () => {
    expect(ok(questionDataSchema, { classification: validClassification })).toBe(true);
  });
  it("rejects duplicate category ids", () => {
    expect(
      ok(questionDataSchema, {
        classification: {
          ...validClassification,
          categories: [
            { id: "x", label: "X" },
            { id: "x", label: "X2" },
          ],
        },
      }),
    ).toBe(false);
  });
  it("rejects duplicate card ids", () => {
    expect(
      ok(questionDataSchema, {
        classification: {
          ...validClassification,
          cards: [
            { id: "c1", text: "1", categoryId: "x" },
            { id: "c1", text: "2", categoryId: "y" },
          ],
        },
      }),
    ).toBe(false);
  });
  it("rejects a card referencing an unknown category", () => {
    expect(
      ok(questionDataSchema, {
        classification: {
          ...validClassification,
          cards: [{ id: "c1", text: "1", categoryId: "zzz" }],
        },
      }),
    ).toBe(false);
  });
  it("rejects a card with neither text nor media", () => {
    expect(
      ok(questionDataSchema, {
        classification: {
          ...validClassification,
          cards: [{ id: "c1", categoryId: "x" }],
        },
      }),
    ).toBe(false);
  });
  it("accepts a media-only card (no text)", () => {
    expect(
      ok(questionDataSchema, {
        classification: {
          ...validClassification,
          cards: [
            { id: "c1", categoryId: "x", mediaUrl: "https://x/i.png", mediaKind: "IMAGE" },
            { id: "c2", text: "2", categoryId: "y" },
          ],
        },
      }),
    ).toBe(true);
  });
});

// ─── GROUP: children + per-type child rules ────────────────────────────────────
describe("questionDataSchema — GROUP children rules", () => {
  const choiceChild = {
    id: "ch1",
    type: "SINGLE_CHOICE" as const,
    prompt: "Q",
    options: [{ text: "a", isCorrect: true }, { text: "b" }],
  };
  it("accepts a well-formed GROUP with a choice child", () => {
    expect(ok(questionDataSchema, { group: { children: [choiceChild] } })).toBe(true);
  });
  it("rejects an empty children array", () => {
    expect(ok(questionDataSchema, { group: { children: [] } })).toBe(false);
  });
  it("rejects more than 20 children", () => {
    expect(ok(questionDataSchema, { group: { children: Array(21).fill(choiceChild) } })).toBe(
      false,
    );
  });
  it("rejects a choice-type child with fewer than 2 options", () => {
    expect(
      ok(questionDataSchema, {
        group: { children: [{ ...choiceChild, options: [{ text: "a" }] }] },
      }),
    ).toBe(false);
  });
  it("enforces FILL_BLANK marker/blank alignment on a GROUP child", () => {
    expect(
      ok(questionDataSchema, {
        group: {
          children: [
            {
              id: "ch2",
              type: "FILL_BLANK",
              prompt: "no markers",
              data: { blanks: [{ accept: ["4"] }] },
            },
          ],
        },
      }),
    ).toBe(false);
    expect(
      ok(questionDataSchema, {
        group: {
          children: [
            {
              id: "ch2",
              type: "FILL_BLANK",
              prompt: "2+2=<1>",
              data: { blanks: [{ accept: ["4"] }] },
            },
          ],
        },
      }),
    ).toBe(true);
  });
  it("requires at least 2 pairs for a MATCHING GROUP child", () => {
    expect(
      ok(questionDataSchema, {
        group: {
          children: [
            {
              id: "ch3",
              type: "MATCHING",
              prompt: "Q",
              data: { pairs: [{ left: "a", right: "1" }] },
            },
          ],
        },
      }),
    ).toBe(false);
  });
  it("requires classification config for a CLASSIFICATION GROUP child", () => {
    expect(
      ok(questionDataSchema, {
        group: { children: [{ id: "ch4", type: "CLASSIFICATION", prompt: "Q" }] },
      }),
    ).toBe(false);
  });
});

// ─── quizSchema: CLASSIFICATION and GROUP top-level questions ─────────────────
describe("quizSchema — CLASSIFICATION and GROUP question types", () => {
  const validClassification = {
    categories: [
      { id: "x", label: "X" },
      { id: "y", label: "Y" },
    ],
    cards: [
      { id: "c1", text: "1", categoryId: "x" },
      { id: "c2", text: "2", categoryId: "y" },
    ],
  };
  it("requires a classification config for a CLASSIFICATION question", () => {
    expect(ok(quizSchema, { questions: [{ prompt: "Q", type: "CLASSIFICATION", data: {} }] })).toBe(
      false,
    );
    expect(
      ok(quizSchema, {
        questions: [
          { prompt: "Q", type: "CLASSIFICATION", data: { classification: validClassification } },
        ],
      }),
    ).toBe(true);
  });
  it("requires at least 1 GROUP child", () => {
    expect(ok(quizSchema, { questions: [{ prompt: "Q", type: "GROUP", data: {} }] })).toBe(false);
    expect(
      ok(quizSchema, {
        questions: [
          {
            prompt: "Q",
            type: "GROUP",
            data: {
              group: {
                children: [
                  {
                    id: "ch1",
                    type: "SINGLE_CHOICE",
                    prompt: "Sub",
                    options: [{ text: "a", isCorrect: true }, { text: "b" }],
                  },
                ],
              },
            },
          },
        ],
      }),
    ).toBe(true);
  });
});

// ─── Bank question: CLASSIFICATION / GROUP refine branches ────────────────────
describe("bankQuestion schemas — CLASSIFICATION and GROUP branches", () => {
  const validClassification = {
    categories: [
      { id: "x", label: "X" },
      { id: "y", label: "Y" },
    ],
    cards: [
      { id: "c1", text: "1", categoryId: "x" },
      { id: "c2", text: "2", categoryId: "y" },
    ],
  };
  it("create requires classification config for CLASSIFICATION type", () => {
    expect(ok(bankQuestionCreateSchema, { prompt: "Q", type: "CLASSIFICATION", data: {} })).toBe(
      false,
    );
    expect(
      ok(bankQuestionCreateSchema, {
        prompt: "Q",
        type: "CLASSIFICATION",
        data: { classification: validClassification },
      }),
    ).toBe(true);
  });
  it("create requires at least 1 GROUP child", () => {
    expect(ok(bankQuestionCreateSchema, { prompt: "Q", type: "GROUP", data: {} })).toBe(false);
    expect(
      ok(bankQuestionCreateSchema, {
        prompt: "Q",
        type: "GROUP",
        data: { group: { children: [] } },
      }),
    ).toBe(false);
  });
  it("assertBankAnswerShape rejects CLASSIFICATION and GROUP with missing/empty data", () => {
    expect(() =>
      assertBankAnswerShape({ type: "CLASSIFICATION", data: {}, options: [] }),
    ).toThrow();
    expect(() =>
      assertBankAnswerShape({
        type: "GROUP",
        data: { group: { children: [] } },
        options: [],
      }),
    ).toThrow();
  });
  it("update allows bare data or type patch without synthesizing choice defaults, and rejects empty body", () => {
    expect(bankQuestionUpdateSchema.parse({ data: { classification: undefined } })).toEqual({
      data: {},
    });
    expect(bankQuestionUpdateSchema.parse({ type: "CLASSIFICATION" })).toEqual({
      type: "CLASSIFICATION",
    });
    expect(ok(bankQuestionUpdateSchema, {})).toBe(false);
  });
});

// ─── Misc partial / gating schemas ─────────────────────────────────────────────
describe("liveSessionUpdateSchema / proctorConfigSchema / adminAuditLogsQuerySchema", () => {
  it("live session update is fully partial", () => {
    expect(ok(liveSessionUpdateSchema, {})).toBe(true);
    expect(ok(liveSessionUpdateSchema, { title: "New title" })).toBe(true);
  });
  it("proctor config bounds awayGraceSeconds and pledgeText length", () => {
    expect(
      ok(proctorConfigSchema, { enabled: true, awayGraceSeconds: 30, pledgeText: "I pledge" }),
    ).toBe(true);
    expect(
      ok(proctorConfigSchema, { enabled: true, awayGraceSeconds: 1, pledgeText: "I pledge" }),
    ).toBe(false);
    expect(ok(proctorConfigSchema, { enabled: true, awayGraceSeconds: 30, pledgeText: "hi" })).toBe(
      false,
    );
  });

  /**
   * Both boxes are reachable from the proctoring form, so a raw zod string would
   * fail the key-shape test in `serverErrorText` and degrade to "Invalid data."
   * under the box — losing the one thing the message was for.
   */
  it("proctor config reports i18n keys, not zod prose", () => {
    const messageFor = (input: unknown) => {
      const result = proctorConfigSchema.safeParse(input);
      return result.success ? null : result.error.issues[0]?.message;
    };
    const base = { enabled: true, awayGraceSeconds: 30, pledgeText: "I pledge" };
    expect(messageFor({ ...base, awayGraceSeconds: 4 })).toBe("errors.field.graceRange");
    expect(messageFor({ ...base, awayGraceSeconds: 601 })).toBe("errors.field.graceRange");
    // Clearing a number box yields "" → Number("") === 0, so the floor must hold.
    expect(messageFor({ ...base, awayGraceSeconds: 0 })).toBe("errors.field.graceRange");
    expect(messageFor({ ...base, awayGraceSeconds: 30.5 })).toBe("errors.field.graceRange");
    expect(messageFor({ ...base, pledgeText: "hi" })).toBe("errors.field.pledgeLength");
    expect(messageFor({ ...base, pledgeText: "x".repeat(121) })).toBe("errors.field.pledgeLength");
  });
  it("admin audit-logs query preprocesses an empty action to undefined", () => {
    const p = adminAuditLogsQuerySchema.parse({ action: "" });
    expect(p.action).toBeUndefined();
    // Unknown actions are stripped (not rejected) so old bookmarks don't 400.
    const bogus = adminAuditLogsQuerySchema.parse({ action: "not_a_real_action" });
    expect(bogus.action).toBeUndefined();
  });
});

// ─── CHART: nullish-fallback branches (an empty `values` array bypasses the
// per-series length check, so the reduce's `?? 0` fallback actually fires) ────
describe("questionDataSchema — chart nullish-fallback branches", () => {
  it("PIE: a series with an empty values array still gets reduced via the ?? 0 fallback", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "PIE",
          tasks: { values: true, labels: false },
          series: [
            { label: "A", values: [] as unknown as number[] },
            { label: "B", values: [100] },
          ],
        },
      }),
    ).toBe(false); // still rejected (the length-!==1 issue), but the fallback ran
  });
  it("BAR: a series with an empty values array still gets reduced via the ?? 0 fallback", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "BAR",
          tasks: { values: true, labels: false },
          series: [{ label: "A", values: [] as unknown as number[] }],
        },
      }),
    ).toBe(false);
  });
  it("AREA: omitting xLabels falls back to nx=0 via the ?? 0 fallback", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "AREA",
          tasks: { values: true, labels: false },
          series: [
            { label: "A", values: [50] },
            { label: "B", values: [50] },
          ],
        },
      }),
    ).toBe(false); // fewer than 2 xLabels (defaulted from the missing field)
  });
  it("AREA: a series value that fails number coercion still gets reduced via the per-column ?? 0 fallback", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "AREA",
          tasks: { values: true, labels: false },
          xLabels: ["2020", "2021"],
          series: [
            { label: "A", values: [50, 50] },
            { label: "B", values: [50, null as unknown as number] },
          ],
        },
      }),
    ).toBe(false); // column 2 (50 + null-as-0 = 50) fails to sum to 100
  });
  it("an unrecognized chart kind never enters the PIE/BAR/AREA branches (fails the enum check)", () => {
    expect(
      ok(questionDataSchema, {
        chart: {
          kind: "LINE" as unknown as "PIE",
          tasks: { values: true, labels: false },
          series: [{ label: "A", values: [1] }],
        },
      }),
    ).toBe(false);
  });
});

// ─── GROUP children: valid MATCHING / CLASSIFICATION children (false branch of
// each per-type check, not just the rejection branch) ─────────────────────────
describe("questionDataSchema — GROUP children, valid MATCHING/CLASSIFICATION", () => {
  it("accepts a GROUP whose child is a well-formed MATCHING exercise", () => {
    expect(
      ok(questionDataSchema, {
        group: {
          children: [
            {
              id: "ch1",
              type: "MATCHING",
              prompt: "Match",
              data: {
                pairs: [
                  { left: "a", right: "1" },
                  { left: "b", right: "2" },
                ],
              },
            },
          ],
        },
      }),
    ).toBe(true);
  });
  it("rejects a MATCHING GROUP child with no data at all", () => {
    expect(
      ok(questionDataSchema, {
        group: { children: [{ id: "ch1", type: "MATCHING", prompt: "Match" }] },
      }),
    ).toBe(false);
  });
  it("accepts a GROUP whose child is a well-formed CLASSIFICATION exercise", () => {
    expect(
      ok(questionDataSchema, {
        group: {
          children: [
            {
              id: "ch1",
              type: "CLASSIFICATION",
              prompt: "Sort",
              data: {
                classification: {
                  categories: [
                    { id: "x", label: "X" },
                    { id: "y", label: "Y" },
                  ],
                  cards: [
                    { id: "c1", text: "1", categoryId: "x" },
                    { id: "c2", text: "2", categoryId: "y" },
                  ],
                },
              },
            },
          ],
        },
      }),
    ).toBe(true);
  });
});

// ─── quizSchema: a valid top-level MATCHING question (false branch of the
// insufficient-pairs check, not just the rejection) ────────────────────────────
describe("quizSchema — a valid top-level MATCHING question", () => {
  it("accepts a MATCHING question with 2+ pairs", () => {
    expect(
      ok(quizSchema, {
        questions: [
          {
            prompt: "Match",
            type: "MATCHING",
            data: {
              pairs: [
                { left: "a", right: "1" },
                { left: "b", right: "2" },
              ],
            },
          },
        ],
      }),
    ).toBe(true);
  });
});

// ─── bankQuestion schemas: valid type-specific payloads (false branch of each
// missing-data check in bankQuestionRefine, not just the rejection) ───────────
describe("bankQuestion schemas — valid type-specific payloads", () => {
  const base = { prompt: "Q", options: [] as unknown[] };
  it("accepts a FILL_BLANK with a matching blank/marker", () => {
    expect(
      ok(bankQuestionCreateSchema, {
        ...base,
        prompt: "2+2=<1>",
        type: "FILL_BLANK",
        data: { blanks: [{ accept: ["4"] }] },
      }),
    ).toBe(true);
  });
  it("accepts a MATCHING with 2+ pairs", () => {
    expect(
      ok(bankQuestionCreateSchema, {
        ...base,
        type: "MATCHING",
        data: {
          pairs: [
            { left: "a", right: "1" },
            { left: "b", right: "2" },
          ],
        },
      }),
    ).toBe(true);
  });
  it("accepts a CHART with a well-formed chart config", () => {
    expect(
      ok(bankQuestionCreateSchema, {
        ...base,
        type: "CHART",
        data: { chart: pieChart },
      }),
    ).toBe(true);
  });
  it("accepts a GROUP with at least 1 child", () => {
    const choiceChild = {
      id: "ch1",
      type: "SINGLE_CHOICE" as const,
      prompt: "Sub",
      options: [{ text: "a", isCorrect: true }, { text: "b" }],
    };
    expect(
      ok(bankQuestionCreateSchema, {
        ...base,
        type: "GROUP",
        data: { group: { children: [choiceChild] } },
      }),
    ).toBe(true);
  });
  it("rejects a GROUP whose `data.group` has no `children` key at all (nullish fallback)", () => {
    expect(
      ok(bankQuestionCreateSchema, {
        ...base,
        type: "GROUP",
        data: { group: {} },
      }),
    ).toBe(false);
  });
  it("rejects a GROUP with no `data` field at all", () => {
    expect(ok(bankQuestionCreateSchema, { ...base, type: "GROUP" })).toBe(false);
  });
});

describe("audio validation (D-192)", () => {
  it("LESSON_TYPES includes AUDIO", () => {
    expect(LESSON_TYPES).toContain("AUDIO");
  });
  it("MEDIA_KINDS includes AUDIO", () => {
    expect(MEDIA_KINDS).toContain("AUDIO");
  });
  it("lessonCreateSchema accepts an audioUrl", () => {
    expect(
      ok(lessonCreateSchema, {
        title: "Listening 1",
        type: "AUDIO",
        audioUrl: "https://media.example.com/audio/a.mp3",
      }),
    ).toBe(true);
  });
  it("lessonCreateSchema rejects a non-URL audioUrl", () => {
    expect(ok(lessonCreateSchema, { title: "x", type: "AUDIO", audioUrl: "not-a-url" })).toBe(
      false,
    );
  });
});

describe("questionDataSchema — audio transcript (D-251)", () => {
  it("accepts a transcript override and an explicit reveal", () => {
    const parsed = questionDataSchema.parse({
      audioTranscript: "Woman: Good morning.",
      audioTranscriptReveal: "always",
    });
    expect(parsed?.audioTranscript).toBe("Woman: Good morning.");
    expect(parsed?.audioTranscriptReveal).toBe("always");
  });

  it("accepts data with neither field (every pre-existing question)", () => {
    expect(ok(questionDataSchema, { audioMaxPlays: 3 })).toBe(true);
  });

  it("rejects an unknown reveal value", () => {
    expect(ok(questionDataSchema, { audioTranscriptReveal: "on_correct" })).toBe(false);
  });

  it("rejects a transcript past the shared ceiling", () => {
    expect(ok(questionDataSchema, { audioTranscript: "x".repeat(20001) })).toBe(false);
  });
});

describe("audioPlaysQuerySchema", () => {
  it("parses a well-formed query", () => {
    expect(audioPlaysQuerySchema.parse({ userId: "u1", lessonId: "l1" })).toEqual({
      userId: "u1",
      lessonId: "l1",
    });
  });

  it("rejects a missing or empty userId/lessonId", () => {
    expect(ok(audioPlaysQuerySchema, { lessonId: "l1" })).toBe(false);
    expect(ok(audioPlaysQuerySchema, { userId: "", lessonId: "l1" })).toBe(false);
  });
});

describe("access lock fields on section/lesson (D-410)", () => {
  const from = "2026-10-10T00:00:00.000Z";
  const until = "2026-10-01T00:00:00.000Z";

  it("section create + update nhận mật khẩu và lịch", () => {
    expect(
      sectionCreateSchema.parse({ title: "A", password: "pw", availableFrom: from }),
    ).toMatchObject({ password: "pw", availableFrom: new Date(from) });
    expect(sectionUpdateSchema.parse({ password: null })).toEqual({ password: null });
  });

  it("từ chối cửa sổ đảo ngược ở nhóm và bài (BR-7)", () => {
    expect(() =>
      sectionUpdateSchema.parse({ availableFrom: from, availableUntil: until }),
    ).toThrow();
    expect(() =>
      lessonUpdateSchema.parse({ availableFrom: from, availableUntil: until }),
    ).toThrow();
  });

  it("lesson update nhận trường khoá; lesson create thì KHÔNG", () => {
    expect(lessonUpdateSchema.parse({ password: "pw" })).toEqual({ password: "pw" });
    expect(lessonCreateSchema.parse({ title: "L", password: "pw" })).not.toHaveProperty("password");
  });

  it("mật khẩu rỗng bị từ chối", () => {
    expect(() => sectionUpdateSchema.parse({ password: "" })).toThrow();
  });
});
