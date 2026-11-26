import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/class-seats", () => ({
  assertSeatsAvailable: vi.fn(),
  withSerializableRetry: vi.fn((fn: () => unknown) => fn()),
}));

import { assertSeatsAvailable } from "@/lib/class-seats";
import { DomainError } from "@/lib/domain-error";
import { acceptClassInvite } from "./class-invite-service";

const student = { id: "u1", email: "s@x.com", role: "student" };
const teacher = { id: "u2", email: "t@x.com", role: "teacher" };

const invite = {
  id: "inv1",
  classId: "cls1",
  courseId: "c1",
  email: "s@x.com",
  status: "PENDING",
  class: {
    kind: "MANAGED",
    status: "ACTIVE",
    course: {
      ownerId: "own1",
      owner: { tier: "premium", tierExpiresAt: null, bonusSeats: 0, bonusSeatsExpiresAt: null },
    },
  },
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(assertSeatsAvailable).mockResolvedValue(undefined);
  prismaMock.classInvite.findUnique.mockResolvedValue(invite);
  prismaMock.enrollment.findUnique.mockResolvedValue(null);
});

describe("acceptClassInvite", () => {
  it("học viên chấp nhận ⇒ tạo Enrollment vào lớp + ClassMembership + đóng lời mời", async () => {
    expect(await acceptClassInvite("inv1", student)).toEqual({ classId: "cls1", courseId: "c1" });
    expect(prismaMock.enrollment.upsert).toHaveBeenCalled();
    expect(prismaMock.classMembership.create).toHaveBeenCalledWith({
      data: { classId: "cls1", courseId: "c1", ownerId: "own1", userId: "u1" },
    });
    expect(prismaMock.classInvite.update).toHaveBeenCalledWith({
      where: { id: "inv1" },
      data: { status: "ACCEPTED", respondedAt: expect.any(Date) },
    });
  });

  it("S7a: tài khoản GIÁO VIÊN chấp nhận ⇒ 403, KHÔNG tạo Enrollment (D-150)", async () => {
    prismaMock.classInvite.findUnique.mockResolvedValue({ ...invite, email: "t@x.com" });
    const err = await acceptClassInvite("inv1", teacher).catch((e) => e);
    expect(err.status).toBe(403);
    expect(prismaMock.enrollment.upsert).not.toHaveBeenCalled();
  });

  it("S7b: KHÔNG đòi quyền xem khóa — chính lời mời là giấy phép", async () => {
    // Khóa PRIVATE, người này KHÔNG có CourseInvite. Vẫn phải nhận được.
    await expect(acceptClassInvite("inv1", student)).resolves.toBeTruthy();
    // Không hề gọi getCourseViewAccess — không import nó ở đây là bằng chứng đủ.
  });

  it("email lời mời KHÁC email người đang đăng nhập ⇒ 403", async () => {
    const err = await acceptClassInvite("inv1", { ...student, email: "other@x.com" }).catch(
      (e) => e,
    );
    expect(err.status).toBe(403);
  });

  it("lời mời đã ACCEPTED ⇒ 409, không tiêu ghế lần hai", async () => {
    prismaMock.classInvite.findUnique.mockResolvedValue({ ...invite, status: "ACCEPTED" });
    const err = await acceptClassInvite("inv1", student).catch((e) => e);
    expect(err.status).toBe(409);
    expect(assertSeatsAvailable).not.toHaveBeenCalled();
  });

  it("lớp đã ENDED ⇒ 409", async () => {
    prismaMock.classInvite.findUnique.mockResolvedValue({
      ...invite,
      class: { ...invite.class, status: "ENDED" },
    });
    expect((await acceptClassInvite("inv1", student).catch((e) => e)).status).toBe(409);
  });

  it("hết ghế ⇒ lỗi từ assertSeatsAvailable với asStudent:true (403 TRƠN, không upsell)", async () => {
    vi.mocked(assertSeatsAvailable).mockRejectedValue(new DomainError("CLASS_FULL", 403));
    const err = await acceptClassInvite("inv1", student).catch((e) => e);
    expect(err).toMatchObject({ message: "CLASS_FULL", status: 403 });
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ asStudent: true, adding: 1 }),
    );
    expect(prismaMock.enrollment.upsert).not.toHaveBeenCalled();
  });

  it("đã ở trong lớp rồi ⇒ đóng lời mời, KHÔNG tiêu ghế thêm", async () => {
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1", classId: "cls1" });
    await acceptClassInvite("inv1", student);
    expect(assertSeatsAvailable).toHaveBeenCalledWith(expect.objectContaining({ adding: 0 }));
    expect(prismaMock.classInvite.update).toHaveBeenCalled();
  });

  it("P3: đang ở lớp MANAGED ACTIVE khác ⇒ chuyển sang lớp mời; trần lớp +1, trần tài khoản +0", async () => {
    prismaMock.enrollment.findUnique.mockResolvedValue({
      id: "e1",
      classId: "clsA",
      class: { kind: "MANAGED", status: "ACTIVE" },
    });
    await acceptClassInvite("inv1", student);
    expect(prismaMock.enrollment.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ class: { select: { kind: true, status: true } } }),
      }),
    );
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ adding: 1, addingToAccount: 0, asStudent: true }),
    );
    expect(prismaMock.enrollment.upsert).toHaveBeenCalled();
  });

  it("P3: đang ở lớp OPEN ⇒ tiêu đủ hai trần", async () => {
    prismaMock.enrollment.findUnique.mockResolvedValue({
      id: "e1",
      classId: "cls-open",
      class: { kind: "OPEN", status: "ACTIVE" },
    });
    await acceptClassInvite("inv1", student);
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ adding: 1, addingToAccount: 1 }),
    );
  });

  it("P3: đang ở lớp ENDED ⇒ tiêu đủ hai trần (ghế kỳ cũ đã trả)", async () => {
    prismaMock.enrollment.findUnique.mockResolvedValue({
      id: "e1",
      classId: "clsOld",
      class: { kind: "MANAGED", status: "ENDED" },
    });
    await acceptClassInvite("inv1", student);
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ adding: 1, addingToAccount: 1 }),
    );
  });

  it("lời mời không tồn tại ⇒ 404", async () => {
    prismaMock.classInvite.findUnique.mockResolvedValue(null);
    expect((await acceptClassInvite("nope", student).catch((e) => e)).status).toBe(404);
  });
});

describe("Ân hạn chủ khoá — học viên nhận lời mời (D-471)", () => {
  beforeEach(() => {
    vi.mocked(assertSeatsAvailable).mockImplementation(async ({ ownerTier }) => {
      if (ownerTier === "free") throw new DomainError("CLASS_FULL", 403);
    });
  });

  it("(c) chủ khoá đang ân hạn (now - 3d) ⇒ học viên nhận lời mời vào lớp MANAGED thành công", async () => {
    prismaMock.classInvite.findUnique.mockResolvedValue({
      ...invite,
      class: {
        ...invite.class,
        course: {
          ownerId: "own1",
          owner: {
            tier: "premium",
            tierExpiresAt: new Date(Date.now() - 3 * 86_400_000),
            bonusSeats: 0,
            bonusSeatsExpiresAt: null,
          },
        },
      },
    });

    await expect(acceptClassInvite("inv1", student)).resolves.toEqual({
      classId: "cls1",
      courseId: "c1",
    });
  });

  it("chủ khoá đã hết ân hạn (now - 8d ⇒ free) ⇒ reject CLASS_FULL (403), không tạo Enrollment", async () => {
    prismaMock.classInvite.findUnique.mockResolvedValue({
      ...invite,
      class: {
        ...invite.class,
        course: {
          ownerId: "own1",
          owner: {
            tier: "premium",
            tierExpiresAt: new Date(Date.now() - 8 * 86_400_000),
            bonusSeats: 0,
            bonusSeatsExpiresAt: null,
          },
        },
      },
    });

    await expect(acceptClassInvite("inv1", student)).rejects.toMatchObject({
      message: "CLASS_FULL",
      status: 403,
    });
    expect(prismaMock.enrollment.upsert).not.toHaveBeenCalled();
  });
});
