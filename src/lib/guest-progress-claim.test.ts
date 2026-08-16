import { describe, expect, it } from "vitest";
import { MAX_GUEST_PROGRESS_ITEMS, normalizeGuestProgress } from "./guest-progress-claim";

const allowed = new Set(["l1", "l2", "l3"]);

describe("normalizeGuestProgress", () => {
  it("giữ bài đã hoàn thành, percent null khi không có điểm quiz", () => {
    expect(normalizeGuestProgress({ completedLessonIds: ["l1"], quizScores: {} }, allowed)).toEqual(
      [{ lessonId: "l1", percent: null }],
    );
  });

  // guest lưu SỐ CÂU ĐÚNG / TỔNG; LessonProgress.score là PHẦN TRĂM 0-100.
  it("đổi điểm quiz từ số câu sang phần trăm", () => {
    expect(
      normalizeGuestProgress(
        { completedLessonIds: ["l1"], quizScores: { l1: { score: 3, total: 4 } } },
        allowed,
      ),
    ).toEqual([{ lessonId: "l1", percent: 75 }]);
  });

  it("làm tròn phần trăm", () => {
    expect(
      normalizeGuestProgress(
        { completedLessonIds: ["l1"], quizScores: { l1: { score: 2, total: 3 } } },
        allowed,
      ),
    ).toEqual([{ lessonId: "l1", percent: 67 }]);
  });

  it("total = 0 ⇒ percent null, không chia cho 0", () => {
    expect(
      normalizeGuestProgress(
        { completedLessonIds: ["l1"], quizScores: { l1: { score: 0, total: 0 } } },
        allowed,
      ),
    ).toEqual([{ lessonId: "l1", percent: null }]);
  });

  it("total âm ⇒ percent null", () => {
    expect(
      normalizeGuestProgress(
        { completedLessonIds: ["l1"], quizScores: { l1: { score: 1, total: -4 } } },
        allowed,
      ),
    ).toEqual([{ lessonId: "l1", percent: null }]);
  });

  // Payload nắn tay có thể khai điểm ngoài thang; LessonProgress.score là 0-100.
  it("kẹp phần trăm vào 0..100", () => {
    expect(
      normalizeGuestProgress(
        {
          completedLessonIds: ["l1", "l2"],
          quizScores: { l1: { score: 9, total: 4 }, l2: { score: -3, total: 4 } },
        },
        allowed,
      ),
    ).toEqual([
      { lessonId: "l1", percent: 100 },
      { lessonId: "l2", percent: 0 },
    ]);
  });

  it("bỏ điểm không phải số hữu hạn", () => {
    expect(
      normalizeGuestProgress(
        { completedLessonIds: ["l1"], quizScores: { l1: { score: Number.NaN, total: 4 } } },
        allowed,
      ),
    ).toEqual([{ lessonId: "l1", percent: null }]);
  });

  it("loại bài không thuộc tập được phép", () => {
    expect(
      normalizeGuestProgress({ completedLessonIds: ["l1", "ke-la"], quizScores: {} }, allowed),
    ).toEqual([{ lessonId: "l1", percent: null }]);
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

  it("bỏ qua quizScores có hình dạng sai thay vì nổ", () => {
    expect(
      normalizeGuestProgress({ completedLessonIds: ["l1"], quizScores: { l1: "sai" } }, allowed),
    ).toEqual([{ lessonId: "l1", percent: null }]);
  });

  it("tập được phép rỗng ⇒ không nhận gì", () => {
    expect(
      normalizeGuestProgress({ completedLessonIds: ["l1"], quizScores: {} }, new Set<string>()),
    ).toEqual([]);
  });
});
