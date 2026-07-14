import { describe, expect, it } from "vitest";
import {
  adminBanSchema,
  adminOrdersQuerySchema,
  adminResetProgressSchema,
  adminSetRoleSchema,
  adminSetTierSchema,
  adminUpdateUserSchema,
  assignmentSchema,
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
  deviceApproveSchema,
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
  lessonNoteCreateSchema,
  lessonNoteUpdateSchema,
  lessonProgressSchema,
  liveSessionSchema,
  moduleCreateSchema,
  moduleUnlockSchema,
  notificationBroadcastSchema,
  notificationPreferenceSchema,
  notificationQuerySchema,
  planCreateSchema,
  planFeatureSetSchema,
  questionDataSchema,
  questionsUseChart,
  questionsUseMedia,
  quizCheckSchema,
  quizSchema,
  quizSubmitSchema,
  sectionCreateSchema,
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
    expect(ok(updateProfileSchema, { name: "Jo", username: "jo_99" })).toBe(true);
    expect(ok(updateProfileSchema, {})).toBe(true);
  });
  it("rejects a username with illegal characters or a bad image url", () => {
    expect(ok(updateProfileSchema, { username: "no spaces" })).toBe(false);
    expect(ok(updateProfileSchema, { image: "not-a-url" })).toBe(false);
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
  it("lessonContent accepts any content", () => {
    expect(ok(lessonContentSchema, { content: { any: "thing" } })).toBe(true);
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
    expect(ok(courseSettingSchema, { fontScale: 100, bgType: "color" })).toBe(true);
    expect(ok(courseSettingSchema, { fontScale: 200 })).toBe(false);
    expect(ok(courseSettingSchema, { bgType: "gradient" })).toBe(false);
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
  it("update re-validates the answer shape (zod 4 applies defaults under partial)", () => {
    expect(
      ok(bankQuestionUpdateSchema, {
        prompt: "new",
        type: "SINGLE_CHOICE",
        options: [{ text: "a", isCorrect: true }, { text: "b" }],
      }),
    ).toBe(true);
    expect(
      ok(bankQuestionUpdateSchema, {
        type: "MATCHING",
        data: { pairs: [{ left: "a", right: "1" }] },
      }),
    ).toBe(false);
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

describe("courseAnnouncementSchema / co-teacher / live session", () => {
  it("announcement defaults sendEmail false", () => {
    expect(courseAnnouncementSchema.parse({ title: "T", body: "B" }).sendEmail).toBe(false);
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
describe("deviceApproveSchema / checkoutSchema / downgradeSchema", () => {
  it("device approve requires a token", () => {
    expect(ok(deviceApproveSchema, { token: "t" })).toBe(true);
    expect(ok(deviceApproveSchema, { token: "" })).toBe(false);
  });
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
  it("rejects an endsAt at or before startsAt", () => {
    expect(
      ok(discountCreateSchema, { ...base, startsAt: "2026-08-01", endsAt: "2026-07-01" }),
    ).toBe(false);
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
    expect(ok(adminOrdersQuerySchema, { status: "BOGUS" })).toBe(false);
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
  it("plan key must be lowercase/underscore", () => {
    expect(ok(planCreateSchema, { key: "premium_plan", name: "P", rank: 1 })).toBe(true);
    expect(ok(planCreateSchema, { key: "Premium!", name: "P", rank: 1 })).toBe(false);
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
    expect(questionsUseMedia([{ options: [{ text: "a" } as never] }])).toBe(false);
  });
  it("detects any CHART question", () => {
    expect(questionsUseChart([{ type: "CHART" }])).toBe(true);
    expect(questionsUseChart([{ type: "SINGLE_CHOICE" }])).toBe(false);
  });
});
