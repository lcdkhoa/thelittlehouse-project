import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/class-service", () => ({ getOrCreateOpenClass: vi.fn() }));

import { getOrCreateOpenClass } from "@/lib/class-service";
import { createManagedClass, deleteClass, endClass, updateClass } from "./class-lifecycle";

const managed = { id: "cls1", kind: "MANAGED", status: "ACTIVE", courseId: "c1" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(getOrCreateOpenClass).mockResolvedValue("cls-open");
});

describe("createManagedClass", () => {
  beforeEach(() => {
    prismaMock.class.count.mockResolvedValue(0);
    prismaMock.class.create.mockResolvedValue({ id: "cls-new" });
  });

  it("tạo được khi khóa chưa có lớp MANAGED nào ACTIVE", async () => {
    expect(
      await createManagedClass({ courseId: "c1", title: "Lớp sáng", createdById: "t1" }),
    ).toEqual({ id: "cls-new" });
    expect(prismaMock.class.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ courseId: "c1", kind: "MANAGED", status: "ACTIVE" }),
      }),
    );
  });

  it("đã có 1 lớp MANAGED ACTIVE ⇒ 409 CLASS_ACTIVE_EXISTS, không tạo", async () => {
    prismaMock.class.count.mockResolvedValue(1);

    const err = await createManagedClass({ courseId: "c1", title: "X", createdById: "t1" }).catch(
      (e) => e,
    );
    expect(err.status).toBe(409);
    expect(err.message).toBe("CLASS_ACTIVE_EXISTS");
    expect(prismaMock.class.create).not.toHaveBeenCalled();
  });

  it("CHỈ đếm ACTIVE — lớp ENDED KHÔNG chặn việc mở lớp kỳ sau", async () => {
    await createManagedClass({ courseId: "c1", title: "Kỳ 2", createdById: "t1" });

    expect(prismaMock.class.count).toHaveBeenCalledWith({
      where: { courseId: "c1", kind: "MANAGED", status: "ACTIVE" },
    });
  });

  it("đếm + tạo trong transaction Serializable (chống bấm hai lần)", async () => {
    await createManagedClass({ courseId: "c1", title: "X", createdById: "t1" });

    expect(prismaMock.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "Serializable",
    });
  });

  it("ghi createdById và các trường tuỳ chọn", async () => {
    const startsAt = new Date("2026-09-01");
    await createManagedClass({
      courseId: "c1",
      title: "Lớp tối",
      note: "ghi chú",
      startsAt,
      anchor: "ENROLLMENT",
      createdById: "t9",
    });

    const data = prismaMock.class.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      title: "Lớp tối",
      note: "ghi chú",
      startsAt,
      anchor: "ENROLLMENT",
      createdById: "t9",
    });
  });

  it("không truyền anchor ⇒ không ghi trường đó (để Prisma dùng default)", async () => {
    await createManagedClass({ courseId: "c1", title: "X", createdById: "t1" });
    expect(prismaMock.class.create.mock.calls[0][0].data.anchor).toBeUndefined();
  });
});

describe("updateClass", () => {
  it("sửa được lớp MANAGED", async () => {
    prismaMock.class.findUnique.mockResolvedValue(managed);

    await updateClass("cls1", { title: "Lớp chiều" });
    expect(prismaMock.class.update).toHaveBeenCalledWith({
      where: { id: "cls1" },
      data: { title: "Lớp chiều" },
    });
  });

  it("lớp OPEN ⇒ 403 CLASS_OPEN_IMMUTABLE, không sửa", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...managed, kind: "OPEN" });

    const err = await updateClass("cls1", { title: "X" }).catch((e) => e);
    expect(err.status).toBe(403);
    expect(err.message).toBe("CLASS_OPEN_IMMUTABLE");
    expect(prismaMock.class.update).not.toHaveBeenCalled();
  });

  it("sửa được cả lớp đã ENDED (đổi tên hồ sơ kỳ cũ là hợp lệ)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...managed, status: "ENDED" });

    await updateClass("cls1", { title: "Kỳ 1 - 2025" });
    expect(prismaMock.class.update).toHaveBeenCalled();
  });

  it("patch rỗng không gọi update", async () => {
    prismaMock.class.findUnique.mockResolvedValue(managed);

    await updateClass("cls1", {});
    expect(prismaMock.class.update).not.toHaveBeenCalled();
  });

  it("lớp không tồn tại ⇒ 404", async () => {
    prismaMock.class.findUnique.mockResolvedValue(null);

    const err = await updateClass("nope", { title: "X" }).catch((e) => e);
    expect(err.status).toBe(404);
    expect(err.message).toBe("CLASS_NOT_FOUND");
  });
});

describe("endClass", () => {
  beforeEach(() => {
    prismaMock.class.findUnique.mockResolvedValue(managed);
    // Claim chuyển trạng thái thành công (1 hàng đổi từ ACTIVE sang ENDED).
    prismaMock.class.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 200 });
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 200 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 200 });
  });

  it("mode=review chuyển toàn bộ ghi danh sang lớp OPEN và đóng leftAt THEO LÔ", async () => {
    expect(await endClass("cls1", "review")).toEqual({ released: 200 });

    expect(prismaMock.enrollment.updateMany).toHaveBeenCalledWith({
      where: { classId: "cls1" },
      data: { classId: "cls-open" },
    });
    expect(prismaMock.classMembership.updateMany).toHaveBeenCalledWith({
      where: { classId: "cls1", leftAt: null },
      data: { leftAt: expect.any(Date) },
    });
  });

  it("lớp 200 người: KHÔNG được lặp từng học viên", async () => {
    await endClass("cls1", "review");

    expect(prismaMock.enrollment.update).not.toHaveBeenCalled();
    expect(prismaMock.classMembership.update).not.toHaveBeenCalled();
    expect(prismaMock.classMembership.create).not.toHaveBeenCalled();
  });

  it("mode=remove xoá ghi danh nhưng VẪN đóng leftAt (sổ điểm phải còn)", async () => {
    expect(await endClass("cls1", "remove")).toEqual({ released: 200 });

    expect(prismaMock.enrollment.deleteMany).toHaveBeenCalledWith({ where: { classId: "cls1" } });
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.classMembership.updateMany).toHaveBeenCalled();
  });

  it("mode=remove KHÔNG cần lớp OPEN", async () => {
    await endClass("cls1", "remove");
    expect(getOrCreateOpenClass).not.toHaveBeenCalled();
  });

  it("claim trạng thái bằng updateMany CÓ ĐIỀU KIỆN status=ACTIVE (chống đua)", async () => {
    await endClass("cls1", "review");

    expect(prismaMock.class.updateMany).toHaveBeenCalledWith({
      where: { id: "cls1", status: "ACTIVE" },
      data: { status: "ENDED" },
    });
  });

  it("hai lượt đồng thời: lượt trượt claim ⇒ 409 và KHÔNG side-effect", async () => {
    prismaMock.class.updateMany.mockResolvedValue({ count: 0 });

    const err = await endClass("cls1", "review").catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.message).toBe("CLASS_ALREADY_ENDED");
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.classMembership.updateMany).not.toHaveBeenCalled();
  });

  it("lớp đã ENDED (đọc trước) ⇒ 409 sớm, không mở transaction", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...managed, status: "ENDED" });

    const err = await endClass("cls1", "review").catch((e) => e);
    expect(err.status).toBe(409);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("lớp OPEN ⇒ 403, không bao giờ kết thúc được", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...managed, kind: "OPEN" });

    const err = await endClass("cls1", "review").catch((e) => e);
    expect(err.status).toBe(403);
    expect(err.message).toBe("CLASS_OPEN_IMMUTABLE");
  });

  it("lớp không tồn tại ⇒ 404", async () => {
    prismaMock.class.findUnique.mockResolvedValue(null);
    expect((await endClass("cls1", "review").catch((e) => e)).status).toBe(404);
  });

  it("giải lớp OPEN TRƯỚC khi vào transaction (getOrCreateOpenClass tự mở tx riêng)", async () => {
    const order: string[] = [];
    vi.mocked(getOrCreateOpenClass).mockImplementation(async () => {
      order.push("openClass");
      return "cls-open";
    });
    prismaMock.$transaction.mockImplementation(async (fn: (c: unknown) => unknown) => {
      order.push("tx");
      return fn(prismaMock);
    });

    await endClass("cls1", "review");
    expect(order).toEqual(["openClass", "tx"]);
  });

  it("lớp rỗng vẫn kết thúc được, released = 0", async () => {
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 0 });

    expect(await endClass("cls1", "review")).toEqual({ released: 0 });
  });
});

describe("deleteClass", () => {
  it("lớp MANAGED chưa có lịch sử ⇒ xoá được (tạo sai tên vẫn sửa được)", async () => {
    prismaMock.class.findUnique.mockResolvedValue(managed);
    prismaMock.classMembership.count.mockResolvedValue(0);

    await deleteClass("cls1");
    expect(prismaMock.class.delete).toHaveBeenCalledWith({ where: { id: "cls1" } });
  });

  it("đã có ClassMembership ⇒ 409 CLASS_HAS_HISTORY, không xoá", async () => {
    prismaMock.class.findUnique.mockResolvedValue(managed);
    prismaMock.classMembership.count.mockResolvedValue(3);

    const err = await deleteClass("cls1").catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.message).toBe("CLASS_HAS_HISTORY");
    expect(prismaMock.class.delete).not.toHaveBeenCalled();
  });

  it("lớp ENDED đã có lịch sử cũng không xoá được (hồ sơ kỳ cũ)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...managed, status: "ENDED" });
    prismaMock.classMembership.count.mockResolvedValue(5);

    expect((await deleteClass("cls1").catch((e) => e)).status).toBe(409);
  });

  it("lớp OPEN ⇒ 403, không bao giờ xoá được", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...managed, kind: "OPEN" });

    const err = await deleteClass("cls1").catch((e) => e);
    expect(err.status).toBe(403);
    expect(prismaMock.classMembership.count).not.toHaveBeenCalled();
  });

  it("lớp không tồn tại ⇒ 404", async () => {
    prismaMock.class.findUnique.mockResolvedValue(null);
    expect((await deleteClass("cls1").catch((e) => e)).status).toBe(404);
  });
});
