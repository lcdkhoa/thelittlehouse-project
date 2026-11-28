import { describe, expect, it } from "vitest";
import {
  computeStudyTime,
  type StudyTimeActivity,
  type StudyTimeLesson,
  type StudyTimeProgress,
} from "./study-time";

describe("computeStudyTime", () => {
  const lesson1: StudyTimeLesson = { id: "l1", moduleId: "m1", required: true };
  const lesson2: StudyTimeLesson = { id: "l2", moduleId: "m1", required: true };
  const lessonOptional: StudyTimeLesson = { id: "l_opt", moduleId: "m1", required: false };
  const lessonFinal: StudyTimeLesson = { id: "l_final", moduleId: "m_final", required: true };

  it("1. T rỗng (finalTestModuleId: null): studyMinutes = tổng mọi bài, finalTestMinutes = null", () => {
    const lessons = [lesson1, lesson2, lessonFinal];
    const activities: StudyTimeActivity[] = [
      { lessonId: "l1", firstOpenedAt: new Date("2026-11-20T08:00:00Z"), activeSeconds: 120 },
      { lessonId: "l2", firstOpenedAt: new Date("2026-11-20T08:30:00Z"), activeSeconds: 180 },
      { lessonId: "l_final", firstOpenedAt: new Date("2026-11-20T09:00:00Z"), activeSeconds: 300 },
    ];
    const res = computeStudyTime({
      lessons,
      finalTestModuleId: null,
      activities,
      progress: [],
    });
    // Total 120 + 180 + 300 = 600s = 10 min
    expect(res.studyMinutes).toBe(10);
    expect(res.finalTestMinutes).toBeNull();
  });

  it("2. Có T: bài thuộc T không vào studyMinutes, finalTestMinutes = tổng T", () => {
    const lessons = [lesson1, lesson2, lessonFinal];
    const activities: StudyTimeActivity[] = [
      { lessonId: "l1", firstOpenedAt: new Date("2026-11-20T08:00:00Z"), activeSeconds: 120 },
      { lessonId: "l2", firstOpenedAt: new Date("2026-11-20T08:30:00Z"), activeSeconds: 180 },
      { lessonId: "l_final", firstOpenedAt: new Date("2026-11-20T09:00:00Z"), activeSeconds: 300 },
    ];
    const res = computeStudyTime({
      lessons,
      finalTestModuleId: "m_final",
      activities,
      progress: [],
    });
    // H has l1 and l2: 120 + 180 = 300s = 5 min
    expect(res.studyMinutes).toBe(5);
    // T has l_final: 300s = 5 min
    expect(res.finalTestMinutes).toBe(5);
  });

  it("3. Làm tròn sau khi cộng: 89s + 89s => studyMinutes = 3 (không phải 1+1=2)", () => {
    const lessons = [lesson1, lesson2];
    const activities: StudyTimeActivity[] = [
      { lessonId: "l1", firstOpenedAt: new Date("2026-11-20T08:00:00Z"), activeSeconds: 89 },
      { lessonId: "l2", firstOpenedAt: new Date("2026-11-20T08:30:00Z"), activeSeconds: 89 },
    ];
    const res = computeStudyTime({
      lessons,
      finalTestModuleId: null,
      activities,
      progress: [],
    });
    // 89 + 89 = 178s -> 178/60 = 2.9667 -> round = 3
    expect(res.studyMinutes).toBe(3);
  });

  it("4. Không có activity trên H => studyMinutes = null; có activity 0s => 0", () => {
    const lessons = [lesson1, lesson2];
    const resEmpty = computeStudyTime({
      lessons,
      finalTestModuleId: null,
      activities: [],
      progress: [],
    });
    expect(resEmpty.studyMinutes).toBeNull();

    const resZero = computeStudyTime({
      lessons,
      finalTestModuleId: null,
      activities: [
        { lessonId: "l1", firstOpenedAt: new Date("2026-11-20T08:00:00Z"), activeSeconds: 0 },
      ],
      progress: [],
    });
    expect(resZero.studyMinutes).toBe(0);
  });

  it("5. studyStartedAt = min của firstOpenedAt và progress.createdAt trên H; bài thuộc T không tính", () => {
    const lessons = [lesson1, lesson2, lessonFinal];
    const d1 = new Date("2026-11-20T08:15:00Z");
    const d2 = new Date("2026-11-20T08:00:00Z"); // earlier via createdAt
    const dFinalEarlier = new Date("2026-11-20T07:00:00Z"); // earlier but in T

    const activities: StudyTimeActivity[] = [
      { lessonId: "l1", firstOpenedAt: d1, activeSeconds: 60 },
      { lessonId: "l_final", firstOpenedAt: dFinalEarlier, activeSeconds: 60 },
    ];
    const progress: StudyTimeProgress[] = [
      {
        lessonId: "l2",
        status: "IN_PROGRESS",
        completedAt: null,
        createdAt: d2,
      },
    ];

    const res = computeStudyTime({
      lessons,
      finalTestModuleId: "m_final",
      activities,
      progress,
    });
    // dFinalEarlier is ignored because l_final is in T. Min between d1 and d2 is d2.
    expect(res.studyStartedAt).toEqual(d2);
  });

  it("5b. bài thuộc module kiểm tra (T) có progress.createdAt sớm hơn mọi mốc của H => studyStartedAt không lấy mốc đó (M2)", () => {
    const lessons = [lesson1, lessonFinal];
    const dH = new Date("2026-11-20T08:00:00Z");
    const dTEarlier = new Date("2026-11-20T06:00:00Z");

    const activities: StudyTimeActivity[] = [
      { lessonId: "l1", firstOpenedAt: dH, activeSeconds: 60 },
    ];
    const progress: StudyTimeProgress[] = [
      {
        lessonId: "l_final",
        status: "COMPLETED",
        completedAt: dTEarlier,
        createdAt: dTEarlier,
      },
    ];

    const res = computeStudyTime({
      lessons,
      finalTestModuleId: "m_final",
      activities,
      progress,
    });
    expect(res.studyStartedAt).toEqual(dH);
  });

  it("6. studyFinishedAt = max completedAt trên H* khi đủ; thiếu bài bắt buộc => null; tuỳ chọn không chặn; completedAt null => null; H* rỗng => null", () => {
    const lessons = [lesson1, lesson2, lessonOptional, lessonFinal];
    const c1 = new Date("2026-11-20T09:00:00Z");
    const c2 = new Date("2026-11-20T10:00:00Z");

    // Case a: H* đủ (l1, l2 completed), l_opt not completed -> studyFinishedAt = c2
    const progressFull: StudyTimeProgress[] = [
      { lessonId: "l1", status: "COMPLETED", completedAt: c1, createdAt: c1 },
      { lessonId: "l2", status: "COMPLETED", completedAt: c2, createdAt: c2 },
      {
        lessonId: "l_opt",
        status: "IN_PROGRESS",
        completedAt: null,
        createdAt: new Date("2026-11-20T08:00:00Z"),
      },
    ];
    const resFull = computeStudyTime({
      lessons,
      finalTestModuleId: "m_final",
      activities: [],
      progress: progressFull,
    });
    expect(resFull.studyFinishedAt).toEqual(c2);

    // Case b: Missing one required lesson (l2 not completed)
    const progressMissing: StudyTimeProgress[] = [
      { lessonId: "l1", status: "COMPLETED", completedAt: c1, createdAt: c1 },
    ];
    const resMissing = computeStudyTime({
      lessons,
      finalTestModuleId: "m_final",
      activities: [],
      progress: progressMissing,
    });
    expect(resMissing.studyFinishedAt).toBeNull();

    // Case c: Required lesson has completedAt null
    const progressNullDate: StudyTimeProgress[] = [
      { lessonId: "l1", status: "COMPLETED", completedAt: c1, createdAt: c1 },
      { lessonId: "l2", status: "COMPLETED", completedAt: null, createdAt: c2 },
    ];
    const resNullDate = computeStudyTime({
      lessons,
      finalTestModuleId: "m_final",
      activities: [],
      progress: progressNullDate,
    });
    expect(resNullDate.studyFinishedAt).toBeNull();

    // Case d: H* is empty (only optional lessons or empty H)
    const resEmptyHStar = computeStudyTime({
      lessons: [lessonOptional, lessonFinal],
      finalTestModuleId: "m_final",
      activities: [],
      progress: [{ lessonId: "l_opt", status: "COMPLETED", completedAt: c1, createdAt: c1 }],
    });
    expect(resEmptyHStar.studyFinishedAt).toBeNull();
  });

  it("6b. bài bắt buộc có progress status='IN_PROGRESS' nhưng completedAt khác null => studyFinishedAt phải là null (M1)", () => {
    const lessons = [lesson1, lesson2];
    const c1 = new Date("2026-11-20T09:00:00Z");
    const c2 = new Date("2026-11-20T10:00:00Z");
    const progress: StudyTimeProgress[] = [
      { lessonId: "l1", status: "COMPLETED", completedAt: c1, createdAt: c1 },
      { lessonId: "l2", status: "IN_PROGRESS", completedAt: c2, createdAt: c2 },
    ];
    const res = computeStudyTime({
      lessons,
      finalTestModuleId: null,
      activities: [],
      progress,
    });
    expect(res.studyFinishedAt).toBeNull();
  });

  it("7. studySpanHours = hiệu giờ làm tròn 1 chữ số; một đầu null => null; hiệu âm => null", () => {
    const lessons = [lesson1];
    const tStart = new Date("2026-11-20T08:00:00Z");
    const tEnd90Min = new Date("2026-11-20T09:30:00Z"); // 1.5 hours
    const tEndNegative = new Date("2026-11-20T07:00:00Z");

    const res90Min = computeStudyTime({
      lessons,
      finalTestModuleId: null,
      activities: [{ lessonId: "l1", firstOpenedAt: tStart, activeSeconds: 100 }],
      progress: [
        { lessonId: "l1", status: "COMPLETED", completedAt: tEnd90Min, createdAt: tStart },
      ],
    });
    expect(res90Min.studySpanHours).toBe(1.5);

    // Một đầu null (chưa có finished)
    const resOneNull = computeStudyTime({
      lessons,
      finalTestModuleId: null,
      activities: [{ lessonId: "l1", firstOpenedAt: tStart, activeSeconds: 100 }],
      progress: [],
    });
    expect(resOneNull.studySpanHours).toBeNull();

    // Hiệu âm
    const resNegative = computeStudyTime({
      lessons,
      finalTestModuleId: null,
      activities: [{ lessonId: "l1", firstOpenedAt: tStart, activeSeconds: 100 }],
      progress: [
        { lessonId: "l1", status: "COMPLETED", completedAt: tEndNegative, createdAt: tStart },
      ],
    });
    expect(resNegative.studySpanHours).toBeNull();
  });

  it("8. Dòng activity/progress có lessonId lạ => bỏ qua", () => {
    const lessons = [lesson1];
    const activities: StudyTimeActivity[] = [
      {
        lessonId: "unknown_lesson",
        firstOpenedAt: new Date("2026-11-20T07:00:00Z"),
        activeSeconds: 9999,
      },
      { lessonId: "l1", firstOpenedAt: new Date("2026-11-20T08:00:00Z"), activeSeconds: 60 },
    ];
    const progress: StudyTimeProgress[] = [
      {
        lessonId: "unknown_lesson",
        status: "COMPLETED",
        completedAt: new Date("2026-11-20T12:00:00Z"),
        createdAt: new Date("2026-11-20T07:00:00Z"),
      },
      {
        lessonId: "l1",
        status: "COMPLETED",
        completedAt: new Date("2026-11-20T09:00:00Z"),
        createdAt: new Date("2026-11-20T08:00:00Z"),
      },
    ];
    const res = computeStudyTime({
      lessons,
      finalTestModuleId: null,
      activities,
      progress,
    });
    expect(res.studyMinutes).toBe(1); // Only 60s from l1
    expect(res.studyStartedAt).toEqual(new Date("2026-11-20T08:00:00Z"));
    expect(res.studyFinishedAt).toEqual(new Date("2026-11-20T09:00:00Z"));
    expect(res.studySpanHours).toBe(1.0);
  });

  it("3a. bắt đầu học lúc lấy từ firstOpenedAt khi sớm hơn progress.createdAt", () => {
    const lessons = [lesson1];
    const tFirstOpened = new Date("2026-11-20T07:15:00Z");
    const tProgressCreated = new Date("2026-11-20T08:00:00Z");

    const res = computeStudyTime({
      lessons,
      finalTestModuleId: null,
      activities: [{ lessonId: "l1", firstOpenedAt: tFirstOpened, activeSeconds: 100 }],
      progress: [
        { lessonId: "l1", status: "IN_PROGRESS", completedAt: null, createdAt: tProgressCreated },
      ],
    });
    expect(res.studyStartedAt).toEqual(tFirstOpened);
  });

  it("3b. studySpanHours làm tròn 1 chữ số thập phân: 100 phút => 1.7 giờ", () => {
    const lessons = [lesson1];
    const tStart = new Date("2026-11-20T08:00:00Z");
    const tEnd100Min = new Date(tStart.getTime() + 100 * 60 * 1000);

    const res = computeStudyTime({
      lessons,
      finalTestModuleId: null,
      activities: [{ lessonId: "l1", firstOpenedAt: tStart, activeSeconds: 100 }],
      progress: [
        { lessonId: "l1", status: "COMPLETED", completedAt: tEnd100Min, createdAt: tStart },
      ],
    });
    expect(res.studySpanHours).toBe(1.7);
  });

  it("3c. studyFinishedAt là mốc muộn nhất không phụ thuộc thứ tự: đặt bài muộn nhất ở đầu mảng progress", () => {
    const lessons = [lesson1, lesson2];
    const tLater = new Date("2026-11-20T11:00:00Z");
    const tEarlier = new Date("2026-11-20T09:00:00Z");

    const res = computeStudyTime({
      lessons,
      finalTestModuleId: null,
      activities: [],
      progress: [
        { lessonId: "l1", status: "COMPLETED", completedAt: tLater, createdAt: tEarlier },
        { lessonId: "l2", status: "COMPLETED", completedAt: tEarlier, createdAt: tEarlier },
      ],
    });
    expect(res.studyFinishedAt).toEqual(tLater);
  });

  it("3d. cột 15 finalTestMinutes làm tròn chứ không cắt: tổng T = 150s (2.5 phút) => 3 phút", () => {
    const lessons = [lessonFinal];
    const res = computeStudyTime({
      lessons,
      finalTestModuleId: "m_final",
      activities: [
        {
          lessonId: "l_final",
          firstOpenedAt: new Date("2026-11-20T08:00:00Z"),
          activeSeconds: 150,
        },
      ],
      progress: [],
    });
    expect(res.finalTestMinutes).toBe(3);
  });

  it("3e. start = finish (khoảng bằng 0) => studySpanHours = 0 (không null)", () => {
    const lessons = [lesson1];
    const tSame = new Date("2026-11-20T08:00:00Z");

    const res = computeStudyTime({
      lessons,
      finalTestModuleId: null,
      activities: [{ lessonId: "l1", firstOpenedAt: tSame, activeSeconds: 10 }],
      progress: [{ lessonId: "l1", status: "COMPLETED", completedAt: tSame, createdAt: tSame }],
    });
    expect(res.studySpanHours).toBe(0);
  });
});
