import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/class-service", () => ({ getOrCreateOpenClass: vi.fn() }));
vi.mock("@/lib/class-seats", () => ({
  assertSeatsAvailable: vi.fn(),
  withSerializableRetry: vi.fn((fn: () => unknown) => fn()),
}));

import { getOrCreateOpenClass } from "@/lib/class-service";
import { assertSeatsAvailable } from "@/lib/class-seats";
import { admitToClass, removeFromClass, resetLearnerProgress } from "./class-lifecycle";

const klass = {
  id: "cls1",
  kind: "MANAGED",
  status: "ACTIVE",
  courseId: "c1",
  course: {
    ownerId: "own1",
    owner: {
      tier: "premium",
      tierExpiresAt: new Date("2027-01-01"),
      bonusSeats: 0,
      bonusSeatsExpiresAt: null,
    },
  },
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(getOrCreateOpenClass).mockResolvedValue("cls-open");
  vi.mocked(assertSeatsAvailable).mockResolvedValue(undefined);
  prismaMock.class.findUnique.mockResolvedValue(klass);
  prismaMock.enrollment.findMany.mockResolvedValue([]);
});

describe("admitToClass", () => {
  it("chuyển học viên đang ở lớp OPEN sang lớp MANAGED, classJoinedAt = now", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "u1", classId: "cls-open" },
    ]);

    const res = await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" });

    expect(res.admitted).toEqual(["u1"]);
    expect(prismaMock.enrollment.updateMany).toHaveBeenCalledWith({
      where: { userId: { in: ["u1"] }, courseId: "c1" },
      data: { classId: "cls1", classJoinedAt: expect.any(Date) },
    });
  });

  it("ghi ClassMembership cho từng người được nhận, kèm snapshot ownerId", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "u1", classId: "cls-open" },
      { id: "e2", userId: "u2", classId: "cls-open" },
    ]);

    await admitToClass({ classId: "cls1", userIds: ["u1", "u2"], actorId: "t1" });

    expect(prismaMock.classMembership.createMany).toHaveBeenCalledWith({
      data: [
        { classId: "cls1", courseId: "c1", ownerId: "own1", userId: "u1" },
        { classId: "cls1", courseId: "c1", ownerId: "own1", userId: "u2" },
      ],
    });
  });

  it("người CHƯA ghi danh ⇒ tạo Enrollment mới vào lớp MANAGED", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([]);

    await admitToClass({ classId: "cls1", userIds: ["u9"], actorId: "t1" });

    expect(prismaMock.enrollment.createMany).toHaveBeenCalledWith({
      data: [{ userId: "u9", courseId: "c1", classId: "cls1", classJoinedAt: expect.any(Date) }],
    });
  });

  it("người ĐÃ ở trong lớp này ⇒ skipped, KHÔNG ghi membership trùng (S2)", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([{ id: "e1", userId: "u1", classId: "cls1" }]);

    const res = await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" });

    expect(res.admitted).toEqual([]);
    expect(res.skipped).toEqual(["u1"]);
    expect(prismaMock.classMembership.createMany).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it("kiểm trần MỘT LẦN cho cả lô, adding = số người THẬT SỰ thêm mới", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "u1", classId: "cls1" }, // đã trong lớp ⇒ không tính
      { id: "e2", userId: "u2", classId: "cls-open" }, // chuyển vào ⇒ tính
    ]);

    await admitToClass({ classId: "cls1", userIds: ["u1", "u2", "u3"], actorId: "t1" });

    expect(assertSeatsAvailable).toHaveBeenCalledTimes(1);
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({
        adding: 2, // u2 chuyển vào + u3 tạo mới
        asStudent: false,
        ownerTier: "premium",
        ownerId: "own1",
        classId: "cls1",
      }),
    );
  });

  it("thiếu ghế ⇒ ném, KHÔNG nhận ai (cả lô ăn hoặc cả lô bỏ)", async () => {
    vi.mocked(assertSeatsAvailable).mockRejectedValue(new Error("FEATURE_LOCKED"));

    await expect(
      admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" }),
    ).rejects.toThrow();
    expect(prismaMock.enrollment.createMany).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.classMembership.createMany).not.toHaveBeenCalled();
  });

  it("kiểm trần TRƯỚC mọi phép ghi", async () => {
    const order: string[] = [];
    vi.mocked(assertSeatsAvailable).mockImplementation(async () => {
      order.push("assertSeats");
    });
    prismaMock.enrollment.createMany.mockImplementation(async () => {
      order.push("write");
      return { count: 1 };
    });

    await admitToClass({ classId: "cls1", userIds: ["u9"], actorId: "t1" });
    expect(order).toEqual(["assertSeats", "write"]);
  });

  it("lớp đã ENDED ⇒ 409", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...klass, status: "ENDED" });

    const err = await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" }).catch(
      (e) => e,
    );
    expect(err.status).toBe(409);
    expect(err.message).toBe("CLASS_ALREADY_ENDED");
  });

  it("lớp OPEN ⇒ 403 (không ai được 'nhận vào' lớp học tự do)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...klass, kind: "OPEN" });

    const err = await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" }).catch(
      (e) => e,
    );
    expect(err.status).toBe(403);
    expect(err.message).toBe("CLASS_OPEN_IMMUTABLE");
  });

  it("lớp không tồn tại ⇒ 404", async () => {
    prismaMock.class.findUnique.mockResolvedValue(null);
    expect(
      (await admitToClass({ classId: "x", userIds: ["u1"], actorId: "t1" }).catch((e) => e)).status,
    ).toBe(404);
  });

  it("đóng leftAt của membership đang mở ở lớp KHÁC cùng khóa", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "u1", classId: "cls-old" },
    ]);

    await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" });

    expect(prismaMock.classMembership.updateMany).toHaveBeenCalledWith({
      where: { courseId: "c1", userId: { in: ["u1"] }, classId: { not: "cls1" }, leftAt: null },
      data: { leftAt: expect.any(Date) },
    });
  });

  it("userIds rỗng ⇒ vẫn kiểm tra lớp ACTIVE, rồi trả kết quả rỗng (không tiêu ghế)", async () => {
    // Plan Task 6 từng ghi "không truy vấn gì" — SAI: route invite-only gọi
    // admit([]) rồi tạo ClassInvite; nếu bỏ qua kiểm tra status thì lời mời
    // vẫn được tạo trên lớp ENDED. Validate lớp TRƯỚC early-return.
    const res = await admitToClass({ classId: "cls1", userIds: [], actorId: "t1" });

    expect(res).toEqual({ admitted: [], skipped: [], inOtherClass: [] });
    expect(prismaMock.class.findUnique).toHaveBeenCalled();
    expect(assertSeatsAvailable).not.toHaveBeenCalled();
  });

  it("userIds rỗng trên lớp ENDED ⇒ 409 (chặn tạo ClassInvite rác từ route)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...klass, status: "ENDED" });
    const err = await admitToClass({ classId: "cls1", userIds: [], actorId: "t1" }).catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.message).toBe("CLASS_ALREADY_ENDED");
  });

  it("userIds trùng lặp được gộp trước khi đếm ghế", async () => {
    await admitToClass({ classId: "cls1", userIds: ["u1", "u1", "u1"], actorId: "t1" });

    expect(assertSeatsAvailable).toHaveBeenCalledWith(expect.objectContaining({ adding: 1 }));
  });

  it("chủ khóa null (khóa mồ côi) ⇒ vẫn nhận được, ownerId snapshot là null", async () => {
    prismaMock.class.findUnique.mockResolvedValue({
      ...klass,
      course: { ownerId: null, owner: null },
    });

    await admitToClass({ classId: "cls1", userIds: ["u9"], actorId: "t1" });

    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: null, ownerTier: "free" }),
    );
    expect(prismaMock.classMembership.createMany).toHaveBeenCalledWith({
      data: [{ classId: "cls1", courseId: "c1", ownerId: null, userId: "u9" }],
    });
  });

  it("tier chủ khóa đã hết hạn ⇒ giải về free (trần nhỏ hơn)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({
      ...klass,
      course: {
        ownerId: "own1",
        owner: {
          tier: "ultra",
          tierExpiresAt: new Date("2020-01-01"),
          bonusSeats: 0,
          bonusSeatsExpiresAt: null,
        },
      },
    });

    await admitToClass({ classId: "cls1", userIds: ["u9"], actorId: "t1" });
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ ownerTier: "free" }),
    );
  });

  it("chạy trong transaction Serializable", async () => {
    await admitToClass({ classId: "cls1", userIds: ["u9"], actorId: "t1" });

    expect(prismaMock.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "Serializable",
    });
  });
});

describe("removeFromClass", () => {
  beforeEach(() => {
    prismaMock.class.findUnique.mockResolvedValue(klass);
    prismaMock.enrollment.findFirst.mockResolvedValue({ id: "e1" });
  });

  it("chuyển ghi danh về lớp OPEN và đóng leftAt (học viên VẪN xem được bài)", async () => {
    expect(await removeFromClass({ classId: "cls1", userId: "u1" })).toEqual({ removed: true });

    expect(prismaMock.enrollment.update).toHaveBeenCalledWith({
      where: { id: "e1" },
      data: { classId: "cls-open" },
    });
    expect(prismaMock.classMembership.updateMany).toHaveBeenCalledWith({
      where: { classId: "cls1", userId: "u1", leftAt: null },
      data: { leftAt: expect.any(Date) },
    });
  });

  it("KHÔNG đổi classJoinedAt khi gỡ (lớp OPEN không dùng mốc đó)", async () => {
    await removeFromClass({ classId: "cls1", userId: "u1" });

    expect(prismaMock.enrollment.update.mock.calls[0][0].data.classJoinedAt).toBeUndefined();
  });

  it("KHÔNG thu hồi chứng chỉ đã cấp (§13.8 luật 7)", async () => {
    await removeFromClass({ classId: "cls1", userId: "u1" });

    expect(prismaMock.certificate.update).not.toHaveBeenCalled();
    expect(prismaMock.certificate.delete).not.toHaveBeenCalled();
    expect(prismaMock.certificate.deleteMany).not.toHaveBeenCalled();
  });

  it("người không ở trong lớp ⇒ removed:false, idempotent", async () => {
    prismaMock.enrollment.findFirst.mockResolvedValue(null);

    expect(await removeFromClass({ classId: "cls1", userId: "u1" })).toEqual({ removed: false });
    expect(prismaMock.enrollment.update).not.toHaveBeenCalled();
    expect(prismaMock.classMembership.updateMany).not.toHaveBeenCalled();
    expect(getOrCreateOpenClass).not.toHaveBeenCalled();
  });

  it("chỉ gỡ khi ghi danh ĐANG ở đúng lớp đó", async () => {
    await removeFromClass({ classId: "cls1", userId: "u1" });

    expect(prismaMock.enrollment.findFirst).toHaveBeenCalledWith({
      where: { userId: "u1", courseId: "c1", classId: "cls1" },
      select: { id: true },
    });
  });

  it("lớp OPEN ⇒ 403", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...klass, kind: "OPEN" });

    const err = await removeFromClass({ classId: "cls1", userId: "u1" }).catch((e) => e);
    expect(err.status).toBe(403);
  });

  it("gỡ được khỏi lớp đã ENDED (dọn hồ sơ kỳ cũ)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...klass, status: "ENDED" });

    expect(await removeFromClass({ classId: "cls1", userId: "u1" })).toEqual({ removed: true });
  });

  it("giải lớp OPEN TRƯỚC transaction", async () => {
    const order: string[] = [];
    vi.mocked(getOrCreateOpenClass).mockImplementation(async () => {
      order.push("openClass");
      return "cls-open";
    });
    prismaMock.$transaction.mockImplementation(async (fn: (c: unknown) => unknown) => {
      order.push("tx");
      return fn(prismaMock);
    });

    await removeFromClass({ classId: "cls1", userId: "u1" });
    expect(order).toEqual(["openClass", "tx"]);
  });
});

describe("resetLearnerProgress (§5.7 — phạm vi phải CHÍNH XÁC)", () => {
  beforeEach(() => {
    prismaMock.lessonProgress.deleteMany.mockResolvedValue({ count: 12 });
    prismaMock.quizAttempt.deleteMany.mockResolvedValue({ count: 4 });
    prismaMock.moduleUnlock.deleteMany.mockResolvedValue({ count: 1 });
    // Mở khoá cấp nhóm / bài (D-410) cũng là tiến độ của người học.
    prismaMock.sectionUnlock.deleteMany.mockResolvedValue({ count: 2 });
    prismaMock.lessonUnlock.deleteMany.mockResolvedValue({ count: 3 });
    prismaMock.videoWatch.deleteMany.mockResolvedValue({ count: 5 });
    prismaMock.checkpointFirstAnswer.deleteMany.mockResolvedValue({ count: 7 });
    prismaMock.lessonActivity.deleteMany.mockResolvedValue({ count: 8 });
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
  });

  it("D-410: xoá cả SectionUnlock + LessonUnlock trong phạm vi khóa; unlocks là TỔNG ba bảng", async () => {
    expect(await resetLearnerProgress({ courseId: "c1", userId: "u1" })).toMatchObject({
      unlocks: 6,
    });
    expect(prismaMock.sectionUnlock.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", section: { module: { courseId: "c1" } } },
    });
    expect(prismaMock.lessonUnlock.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", lesson: { module: { courseId: "c1" } } },
    });
  });

  it("D-468: xoá VideoWatch + CheckpointFirstAnswer trong phạm vi khoá; videoWatches là TỔNG hai bảng", async () => {
    expect(await resetLearnerProgress({ courseId: "c1", userId: "u1" })).toMatchObject({
      videoWatches: 12,
    });
    expect(prismaMock.videoWatch.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", lesson: { module: { courseId: "c1" } } },
    });
    expect(prismaMock.checkpointFirstAnswer.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", lesson: { module: { courseId: "c1" } } },
    });
  });

  it("spec 2026-11-24: xoá LessonActivity trong phạm vi khoá; trả activities", async () => {
    expect(await resetLearnerProgress({ courseId: "c1", userId: "u1" })).toMatchObject({
      activities: 8,
    });
    expect(prismaMock.lessonActivity.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", lesson: { module: { courseId: "c1" } } },
    });
  });

  it("xoá LessonProgress + QuizAttempt + ModuleUnlock trong phạm vi khóa", async () => {
    expect(await resetLearnerProgress({ courseId: "c1", userId: "u1" })).toEqual({
      progress: 12,
      attempts: 4,
      unlocks: 6,
      videoWatches: 12,
      activities: 8,
    });

    expect(prismaMock.lessonProgress.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", lesson: { module: { courseId: "c1" } } },
    });
    expect(prismaMock.quizAttempt.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", lesson: { module: { courseId: "c1" } } },
    });
    expect(prismaMock.moduleUnlock).toBeDefined();
    expect(prismaMock.moduleUnlock.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", module: { courseId: "c1" } },
    });
  });

  it("bỏ dấu tốt nghiệp (completedAt = null)", async () => {
    await resetLearnerProgress({ courseId: "c1", userId: "u1" });

    expect(prismaMock.enrollment.updateMany).toHaveBeenCalledWith({
      where: { userId: "u1", courseId: "c1" },
      data: { completedAt: null },
    });
  });

  it("PHẢI xoá QuizAttempt — Quiz.maxAttempts đếm theo số lần đã làm (D-226)", async () => {
    await resetLearnerProgress({ courseId: "c1", userId: "u1" });
    expect(prismaMock.quizAttempt.deleteMany).toHaveBeenCalled();
  });

  it("KHÔNG xoá Submission (bài đã nộp + điểm giáo viên chấm là HỒ SƠ)", async () => {
    await resetLearnerProgress({ courseId: "c1", userId: "u1" });

    expect(prismaMock.submission.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.submission.delete).not.toHaveBeenCalled();
  });

  it("KHÔNG xoá LessonNote (ghi chú/highlight của học viên)", async () => {
    await resetLearnerProgress({ courseId: "c1", userId: "u1" });
    expect(prismaMock.lessonNote.deleteMany).not.toHaveBeenCalled();
  });

  it("KHÔNG xoá Certificate đã cấp", async () => {
    await resetLearnerProgress({ courseId: "c1", userId: "u1" });

    expect(prismaMock.certificate.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.certificate.delete).not.toHaveBeenCalled();
  });

  it("KHÔNG xoá Enrollment (đặt lại tiến độ ≠ hủy ghi danh)", async () => {
    await resetLearnerProgress({ courseId: "c1", userId: "u1" });

    expect(prismaMock.enrollment.delete).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.deleteMany).not.toHaveBeenCalled();
  });

  it("KHÔNG đổi classId (đặt lại tiến độ ≠ chuyển lớp — hai công tắc độc lập, Đ11)", async () => {
    await resetLearnerProgress({ courseId: "c1", userId: "u1" });

    const data = prismaMock.enrollment.updateMany.mock.calls[0][0].data;
    expect(data.classId).toBeUndefined();
    expect(data.classJoinedAt).toBeUndefined();
  });

  it("chạy trong một transaction (4 phép ghi phải cùng thành hoặc cùng bại)", async () => {
    await resetLearnerProgress({ courseId: "c1", userId: "u1" });
    expect(prismaMock.$transaction).toHaveBeenCalled();
  });
});

describe("admitToClass — nhiều lớp song song (pha 3, P3-8)", () => {
  const inA = {
    id: "e1",
    userId: "u1",
    classId: "clsA",
    class: { kind: "MANAGED", status: "ACTIVE", title: "Lớp sáng" },
  };

  it("đọc kèm loại/trạng thái/tên lớp hiện tại của từng ghi danh", async () => {
    await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" });
    expect(prismaMock.enrollment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          class: { select: { kind: true, status: true, title: true } },
        }),
      }),
    );
  });

  it("em đang ở lớp MANAGED ACTIVE khác, KHÔNG có allowTransfer ⇒ không chuyển, báo inOtherClass", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([inA]);

    const res = await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" });

    expect(res.admitted).toEqual([]);
    expect(res.inOtherClass).toEqual([{ userId: "u1", classId: "clsA", classTitle: "Lớp sáng" }]);
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.classMembership.createMany).not.toHaveBeenCalled();
  });

  it("allowTransfer ⇒ chuyển; trần LỚP +1, trần TÀI KHOẢN +0", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([inA]);

    const res = await admitToClass({
      classId: "cls1",
      userIds: ["u1"],
      actorId: "t1",
      allowTransfer: true,
    });

    expect(res.admitted).toEqual(["u1"]);
    expect(res.inOtherClass).toEqual([]);
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ adding: 1, addingToAccount: 0 }),
    );
    expect(prismaMock.enrollment.updateMany).toHaveBeenCalledWith({
      where: { userId: { in: ["u1"] }, courseId: "c1" },
      data: { classId: "cls1", classJoinedAt: expect.any(Date) },
    });
  });

  it("lô trộn: em ở lớp khác bị loại, em tự do vẫn được nhận và tiêu đủ hai trần", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      inA,
      {
        id: "e2",
        userId: "u2",
        classId: "cls-open",
        class: { kind: "OPEN", status: "ACTIVE", title: null },
      },
    ]);

    const res = await admitToClass({ classId: "cls1", userIds: ["u1", "u2"], actorId: "t1" });

    expect(res.admitted).toEqual(["u2"]);
    expect(res.inOtherClass.map((r) => r.userId)).toEqual(["u1"]);
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ adding: 1, addingToAccount: 1 }),
    );
  });

  it("em ở lớp ENDED (kỳ cũ) ⇒ nhận được bình thường và tiêu ghế tài khoản", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        id: "e3",
        userId: "u3",
        classId: "clsEnded",
        class: { kind: "MANAGED", status: "ENDED", title: "Kỳ 1" },
      },
    ]);

    const res = await admitToClass({ classId: "cls1", userIds: ["u3"], actorId: "t1" });

    expect(res.admitted).toEqual(["u3"]);
    expect(res.inOtherClass).toEqual([]);
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ adding: 1, addingToAccount: 1 }),
    );
  });

  it("đã ở chính lớp đích ⇒ skipped, KHÔNG bị coi là 'lớp khác'", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([{ ...inA, classId: "cls1" }]);

    const res = await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" });

    expect(res.skipped).toEqual(["u1"]);
    expect(res.inOtherClass).toEqual([]);
  });
});
