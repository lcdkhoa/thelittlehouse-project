import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import {
  getClassMemberIds,
  getManagedMemberIds,
  getOpenLearners,
  hasManagedMembership,
  listClasses,
  pickDefaultClass,
  resolveClassForCourse,
  type ClassSummary,
} from "./class-roster";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

const row = (over: Record<string, unknown> = {}) => ({
  id: "cls1",
  courseId: "c1",
  kind: "MANAGED",
  status: "ACTIVE",
  title: "Lớp sáng",
  note: null,
  anchor: "CLASS_START",
  startsAt: null,
  endsAt: null,
  updatedAt: new Date("2026-07-01"),
  _count: { enrollments: 3 },
  ...over,
});

describe("listClasses", () => {
  it("sắp: MANAGED ACTIVE → MANAGED ENDED (mới nhất trước) → OPEN", async () => {
    prismaMock.class.findMany.mockResolvedValue([
      row({ id: "open", kind: "OPEN", title: null, _count: { enrollments: 9 } }),
      row({ id: "ended-old", status: "ENDED", updatedAt: new Date("2026-05-01") }),
      row({ id: "active" }),
      row({ id: "ended-new", status: "ENDED", updatedAt: new Date("2026-06-01") }),
    ]);

    const out = await listClasses("c1");
    expect(out.map((c) => c.id)).toEqual(["active", "ended-new", "ended-old", "open"]);
  });

  it("map seatCount từ _count.enrollments và giữ title null của lớp OPEN", async () => {
    prismaMock.class.findMany.mockResolvedValue([
      row({ id: "open", kind: "OPEN", title: null, _count: { enrollments: 9 } }),
    ]);

    const [open] = await listClasses("c1");
    expect(open.seatCount).toBe(9);
    expect(open.title).toBeNull();
  });

  it("khóa không có lớp nào ⇒ danh sách rỗng", async () => {
    prismaMock.class.findMany.mockResolvedValue([]);
    expect(await listClasses("c1")).toEqual([]);
  });
});

describe("resolveClassForCourse (S4 — chống IDOR)", () => {
  it("lớp thuộc khóa ⇒ trả về", async () => {
    prismaMock.class.findUnique.mockResolvedValue(row());
    expect((await resolveClassForCourse("cls1", "c1"))?.id).toBe("cls1");
  });

  it("lớp thuộc khóa KHÁC ⇒ null (không rò roster khóa khác)", async () => {
    prismaMock.class.findUnique.mockResolvedValue(row({ courseId: "c-other" }));
    expect(await resolveClassForCourse("cls1", "c1")).toBeNull();
  });

  it("lớp không tồn tại ⇒ null", async () => {
    prismaMock.class.findUnique.mockResolvedValue(null);
    expect(await resolveClassForCourse("cls1", "c1")).toBeNull();
  });
});

describe("pickDefaultClass (§13.8 luật 1)", () => {
  const s = (over: Partial<ClassSummary>): ClassSummary => ({
    id: "x",
    kind: "MANAGED",
    status: "ACTIVE",
    title: "T",
    note: null,
    anchor: "CLASS_START",
    startsAt: null,
    endsAt: null,
    seatCount: 0,
    ...over,
  });
  const open = s({ id: "o", kind: "OPEN", title: null });
  const active = s({ id: "a" });
  const ended1 = s({ id: "e1", status: "ENDED" });
  const ended2 = s({ id: "e2", status: "ENDED" });

  it("ưu tiên lớp MANAGED đang ACTIVE", () => {
    expect(pickDefaultClass([active, ended1, open])?.id).toBe("a");
  });

  it("không có ACTIVE thì lấy MANAGED ENDED đầu danh sách (đã sort mới nhất trước)", () => {
    expect(pickDefaultClass([ended2, ended1, open])?.id).toBe("e2");
  });

  it("chỉ còn lớp OPEN thì mới lấy OPEN", () => {
    expect(pickDefaultClass([open])?.id).toBe("o");
  });

  it("danh sách rỗng ⇒ null", () => {
    expect(pickDefaultClass([])).toBeNull();
  });
});

describe("getClassMemberIds (S2 — dedupe)", () => {
  it("lớp ACTIVE chỉ lấy membership đang mở (leftAt null)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }, { userId: "u2" }]);

    expect(await getClassMemberIds("cls1")).toEqual(["u1", "u2"]);
    expect(prismaMock.classMembership.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { classId: "cls1", leftAt: null } }),
    );
  });

  it("lớp ENDED lấy TOÀN BỘ membership (sổ điểm kỳ vừa dạy phải còn đủ)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ status: "ENDED" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }]);

    await getClassMemberIds("cls1");
    expect(prismaMock.classMembership.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { classId: "cls1" } }),
    );
  });

  it("DEDUPE: nhận → gỡ → nhận lại sinh 2 hàng, roster chỉ ra MỘT userId", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ status: "ENDED" });
    prismaMock.classMembership.findMany.mockResolvedValue([
      { userId: "u1" },
      { userId: "u1" },
      { userId: "u2" },
    ]);

    expect(await getClassMemberIds("cls1")).toEqual(["u1", "u2"]);
  });

  it("giữ thứ tự lần tham gia ĐẦU TIÊN khi có hàng trùng", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ status: "ENDED" });
    prismaMock.classMembership.findMany.mockResolvedValue([
      { userId: "u2" },
      { userId: "u1" },
      { userId: "u2" },
    ]);

    expect(await getClassMemberIds("cls1")).toEqual(["u2", "u1"]);
  });

  it("lớp không tồn tại ⇒ rỗng, không truy vấn membership", async () => {
    prismaMock.class.findUnique.mockResolvedValue(null);

    expect(await getClassMemberIds("nope")).toEqual([]);
    expect(prismaMock.classMembership.findMany).not.toHaveBeenCalled();
  });
});

describe("getOpenLearners", () => {
  it("trả học viên đang ở lớp OPEN của khóa", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ openClassId: "cls-open" });
    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        enrolledAt: new Date("2026-07-01"),
        user: { id: "u1", name: "An", email: "a@x", image: null },
      },
    ]);

    const out = await getOpenLearners("c1");
    expect(out).toEqual([
      { id: "u1", name: "An", email: "a@x", image: null, enrolledAt: new Date("2026-07-01") },
    ]);
    expect(prismaMock.enrollment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { courseId: "c1", classId: "cls-open" } }),
    );
  });

  it("khóa chưa có lớp OPEN ⇒ rỗng, không truy vấn ghi danh", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ openClassId: null });

    expect(await getOpenLearners("c1")).toEqual([]);
    expect(prismaMock.enrollment.findMany).not.toHaveBeenCalled();
  });

  it("khóa không tồn tại ⇒ rỗng", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    expect(await getOpenLearners("c1")).toEqual([]);
  });
});

describe("hasManagedMembership / getManagedMemberIds", () => {
  it("từng vào lớp MANAGED (KỂ CẢ đã leftAt) ⇒ true", async () => {
    prismaMock.class.findMany.mockResolvedValue([{ id: "cls1" }]);
    prismaMock.classMembership.findFirst.mockResolvedValue({ id: "m1" });

    expect(await hasManagedMembership("u1", "c1")).toBe(true);
    // Không có điều kiện leftAt ⇒ lớp kết thúc không làm mất đủ điều kiện.
    const arg = prismaMock.classMembership.findFirst.mock.calls[0][0];
    expect(arg.where.leftAt).toBeUndefined();
  });

  it("chưa từng vào lớp MANAGED ⇒ false", async () => {
    prismaMock.class.findMany.mockResolvedValue([{ id: "cls1" }]);
    prismaMock.classMembership.findFirst.mockResolvedValue(null);
    expect(await hasManagedMembership("u1", "c1")).toBe(false);
  });

  it("khóa không có lớp MANAGED nào ⇒ false, không truy vấn membership", async () => {
    prismaMock.class.findMany.mockResolvedValue([]);

    expect(await hasManagedMembership("u1", "c1")).toBe(false);
    expect(prismaMock.classMembership.findFirst).not.toHaveBeenCalled();
  });

  it("getManagedMemberIds dedupe theo userId qua nhiều lớp", async () => {
    prismaMock.class.findMany.mockResolvedValue([{ id: "cls1" }, { id: "cls2" }]);
    prismaMock.classMembership.findMany.mockResolvedValue([
      { userId: "u1" },
      { userId: "u1" },
      { userId: "u2" },
    ]);

    expect(await getManagedMemberIds("c1")).toEqual(["u1", "u2"]);
  });

  it("getManagedMemberIds: khóa không có lớp MANAGED ⇒ rỗng, không truy vấn", async () => {
    prismaMock.class.findMany.mockResolvedValue([]);

    expect(await getManagedMemberIds("c1")).toEqual([]);
    expect(prismaMock.classMembership.findMany).not.toHaveBeenCalled();
  });
});
