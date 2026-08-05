import { describe, expect, it } from "vitest";
import {
  drawServed,
  EXAM_SUBMIT_GRACE_SECONDS,
  ExamOptions,
  isAttemptOverdue,
  isExamQuiz,
  parseServed,
} from "./quiz-exam";

const opts = (over: Partial<ExamOptions> = {}): ExamOptions => ({
  timeLimitSeconds: null,
  poolSize: null,
  shuffleQuestions: false,
  shuffleOptions: false,
  ...over,
});

describe("isExamQuiz", () => {
  it("is false for a plain quiz", () => {
    expect(isExamQuiz(opts())).toBe(false);
  });

  it("is true when any exam feature is set", () => {
    expect(isExamQuiz(opts({ timeLimitSeconds: 600 }))).toBe(true);
    expect(isExamQuiz(opts({ poolSize: 5 }))).toBe(true);
    expect(isExamQuiz(opts({ shuffleQuestions: true }))).toBe(true);
    expect(isExamQuiz(opts({ shuffleOptions: true }))).toBe(true);
  });

  it("ignores non-positive numeric settings", () => {
    expect(isExamQuiz(opts({ timeLimitSeconds: 0, poolSize: 0 }))).toBe(false);
  });
});

const questions = [
  { id: "q1", atSeconds: null, options: [{ id: "a" }, { id: "b" }] },
  { id: "q2", atSeconds: null, options: [{ id: "c" }, { id: "d" }] },
  { id: "q3", atSeconds: null, options: [{ id: "e" }] },
  // in-video checkpoint — excluded from the served draw
  { id: "qv", atSeconds: 30, options: [{ id: "f" }] },
];

describe("drawServed", () => {
  it("excludes in-video (atSeconds != null) questions and keeps teacher order", () => {
    const served = drawServed(questions, opts());
    expect(served.map((s) => s.questionId)).toEqual(["q1", "q2", "q3"]);
    expect(served[0].optionIds).toEqual(["a", "b"]);
  });

  it("samples down to poolSize while preserving teacher order when not shuffling", () => {
    const served = drawServed(questions, opts({ poolSize: 2 }));
    expect(served).toHaveLength(2);
    // order-preserving subset of ["q1","q2","q3"]
    const ids = served.map((s) => s.questionId);
    const idx = ids.map((id) => ["q1", "q2", "q3"].indexOf(id));
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
  });

  it("shuffling keeps the same membership (a permutation)", () => {
    const served = drawServed(questions, opts({ shuffleQuestions: true }));
    expect(served.map((s) => s.questionId).sort()).toEqual(["q1", "q2", "q3"]);
  });

  it("option shuffle preserves the option set per question", () => {
    const served = drawServed(questions, opts({ shuffleOptions: true }));
    const q1 = served.find((s) => s.questionId === "q1")!;
    expect([...q1.optionIds].sort()).toEqual(["a", "b"]);
  });
});

describe("parseServed", () => {
  it("returns [] for non-array input", () => {
    expect(parseServed(null)).toEqual([]);
    expect(parseServed({})).toEqual([]);
  });

  it("keeps well-formed entries and defaults missing optionIds to []", () => {
    expect(
      parseServed([
        { questionId: "q1", optionIds: ["a", "b"] },
        { questionId: "q2" },
        { nope: true },
      ]),
    ).toEqual([
      { questionId: "q1", optionIds: ["a", "b"] },
      { questionId: "q2", optionIds: [] },
    ]);
  });
});

describe("isAttemptOverdue (H2)", () => {
  const t0 = new Date("2026-08-05T10:00:00Z");
  const at = (sec: number) => new Date(t0.getTime() + sec * 1000);

  it("chưa hết giờ ⇒ false", () => {
    expect(isAttemptOverdue(t0, 600, at(599))).toBe(false);
  });

  it("vừa hết giờ, còn trong grace ⇒ false (client auto-submit luôn tới muộn vài giây)", () => {
    expect(isAttemptOverdue(t0, 600, at(600))).toBe(false);
    expect(isAttemptOverdue(t0, 600, at(600 + EXAM_SUBMIT_GRACE_SECONDS))).toBe(false);
  });

  it("quá grace một giây ⇒ true", () => {
    expect(isAttemptOverdue(t0, 600, at(600 + EXAM_SUBMIT_GRACE_SECONDS + 1))).toBe(true);
  });

  it("quiz không giới hạn thời gian (null hoặc 0) ⇒ không bao giờ quá hạn", () => {
    expect(isAttemptOverdue(t0, null, at(99_999))).toBe(false);
    expect(isAttemptOverdue(t0, 0, at(99_999))).toBe(false);
  });

  it("không có startedAt (attempt legacy) ⇒ không quá hạn, vì không có mốc để so", () => {
    expect(isAttemptOverdue(null, 600, at(99_999))).toBe(false);
  });

  it("đồng hồ lệch âm (now trước startedAt) ⇒ không quá hạn", () => {
    expect(isAttemptOverdue(t0, 600, at(-5_000))).toBe(false);
  });
});
