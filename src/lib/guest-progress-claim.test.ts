import { describe, expect, it } from "vitest";
import {
  MAX_GUEST_PROGRESS_ITEMS,
  isClaimableLesson,
  normalizeGuestProgress,
  type ClaimableLesson,
} from "./guest-progress-claim";

const allowed = new Set(["l1", "l2", "l3"]);

describe("normalizeGuestProgress", () => {
  it("giữ bài đã hoàn thành, không kèm điểm", () => {
    expect(normalizeGuestProgress({ completedLessonIds: ["l1"], quizScores: {} }, allowed)).toEqual(
      [{ lessonId: "l1" }],
    );
  });

  it("ignores quizScores entirely", () => {
    const entries = normalizeGuestProgress(
      {
        completedLessonIds: ["l1", "l2"],
        quizScores: {
          l1: { score: 3, total: 4 },
          l2: { score: 9, total: 4 },
        },
      },
      allowed,
    );

    expect(entries).toEqual([{ lessonId: "l1" }, { lessonId: "l2" }]);
    for (const entry of entries) {
      expect(entry).not.toHaveProperty("percent");
    }
  });

  it("loại bài không thuộc tập được phép", () => {
    expect(
      normalizeGuestProgress({ completedLessonIds: ["l1", "ke-la"], quizScores: {} }, allowed),
    ).toEqual([{ lessonId: "l1" }]);
  });

  it("khử trùng lặp", () => {
    expect(
      normalizeGuestProgress({ completedLessonIds: ["l1", "l1"], quizScores: {} }, allowed),
    ).toHaveLength(1);
  });

  it("cắt ở trần MAX_GUEST_PROGRESS_ITEMS", () => {
    const many = Array.from({ length: MAX_GUEST_PROGRESS_ITEMS + 50 }, (_, i) => `x${i}`);
    const all = new Set(many);
    expect(normalizeGuestProgress({ completedLessonIds: many, quizScores: {} }, all)).toHaveLength(
      MAX_GUEST_PROGRESS_ITEMS,
    );
  });

  it.each([
    ["null", null],
    ["chuỗi", "he"],
    ["thiếu mảng", { quizScores: {} }],
    ["completedLessonIds không phải mảng", { completedLessonIds: "l1", quizScores: {} }],
    ["phần tử không phải chuỗi", { completedLessonIds: [1, 2], quizScores: {} }],
  ])("trả mảng rỗng với payload rác: %s", (_label, raw) => {
    expect(normalizeGuestProgress(raw, allowed)).toEqual([]);
  });

  it("tập được phép rỗng ⇒ không nhận gì", () => {
    expect(
      normalizeGuestProgress({ completedLessonIds: ["l1"], quizScores: {} }, new Set<string>()),
    ).toEqual([]);
  });
});

describe("isClaimableLesson", () => {
  const base = { completionEnforced: true, quizRequired: false };
  const cases: [string, ClaimableLesson, boolean][] = [
    ["READING/MANUAL", { ...base, type: "READING", completionRule: "MANUAL" }, true],
    ["READING/SCROLL_END", { ...base, type: "READING", completionRule: "SCROLL_END" }, true],
    ["READING/MIN_TIME", { ...base, type: "READING", completionRule: "MIN_TIME" }, true],
    ["VIDEO/WATCH_END no quiz", { ...base, type: "VIDEO", completionRule: "WATCH_END" }, true],
    [
      "VIDEO/WATCH_END quizRequired",
      { ...base, type: "VIDEO", completionRule: "WATCH_END", quizRequired: true },
      false,
    ],
    [
      "AUDIO/MANUAL quizRequired",
      { ...base, type: "AUDIO", completionRule: "MANUAL", quizRequired: true },
      false,
    ],
    ["QUIZ/PASS_QUIZ", { ...base, type: "QUIZ", completionRule: "PASS_QUIZ" }, false],
    ["QUIZ/MANUAL", { ...base, type: "QUIZ", completionRule: "MANUAL" }, false],
    ["ASSIGNMENT/MANUAL", { ...base, type: "ASSIGNMENT", completionRule: "MANUAL" }, false],
    ["QUIZ/WATCH_END", { ...base, type: "QUIZ", completionRule: "WATCH_END" }, false],
    [
      "ASSIGNMENT/SUBMIT_ASSIGNMENT",
      { ...base, type: "ASSIGNMENT", completionRule: "SUBMIT_ASSIGNMENT" },
      false,
    ],
    [
      "ASSIGNMENT completionEnforced=false",
      {
        ...base,
        type: "ASSIGNMENT",
        completionRule: "SUBMIT_ASSIGNMENT",
        completionEnforced: false,
      },
      true,
    ],
    [
      "QUIZ completionEnforced=false",
      { ...base, type: "QUIZ", completionRule: "PASS_QUIZ", completionEnforced: false },
      false,
    ],
    ["DISCUSSION/MANUAL", { ...base, type: "DISCUSSION", completionRule: "MANUAL" }, true],
    ["unknown rule FOO", { ...base, type: "READING", completionRule: "FOO" }, false],
  ];

  it.each(cases)("%s ⇒ %s", (_label, lesson, expected) => {
    expect(isClaimableLesson(lesson)).toBe(expected);
  });
});
