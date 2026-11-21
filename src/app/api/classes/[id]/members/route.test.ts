import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

let pendingAfter: Promise<unknown>[] = [];

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    after: vi.fn((fn: () => unknown | Promise<unknown>) => {
      pendingAfter.push(Promise.resolve().then(() => fn()));
    }),
  };
});
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requirePermission: vi.fn() };
});
vi.mock("@/lib/class-lifecycle", () => ({ admitToClass: vi.fn() }));
vi.mock("@/lib/class-route-guard", () => ({ resolveClassCourse: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));
vi.mock("@/lib/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit");
  return { ...actual, enforceRateLimit: vi.fn() };
});

import { AuthError, requirePermission } from "@/lib/auth";
import { admitToClass } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { DomainError } from "@/lib/domain-error";
import { FeatureError } from "@/lib/entitlements-core";
import { createTransactionalNotification } from "@/lib/notifications";
import { enforceRateLimit } from "@/lib/rate-limit";
import { POST as rawPOST } from "./route";

const POST: typeof rawPOST = async (...args) => {
  const res = await rawPOST(...args);
  await Promise.all(pendingAfter);
  pendingAfter = [];
  return res;
};

const params = { params: Promise.resolve({ id: "cls1" }) };
const req = (body: unknown) =>
  new Request("http://x/api/classes/cls1/members", {
    method: "POST",
    body: JSON.stringify(body),
  }) as never;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  pendingAfter = [];
  prismaMock.enrollment.findMany.mockResolvedValue([]);
  vi.mocked(resolveClassCourse).mockResolvedValue({ courseId: "c1" });
  vi.mocked(requirePermission).mockResolvedValue({
    user: { id: "t1", role: "teacher", email: "t@x.com" },
  } as never);
  vi.mocked(enforceRateLimit).mockResolvedValue(undefined);
  vi.mocked(admitToClass).mockResolvedValue({
    admitted: [],
    skipped: [],
    inOtherClass: [],
  });
  prismaMock.course.findUnique.mockResolvedValue({ title: "Toán", slug: "toan" });
});

describe("POST /api/classes/[id]/members — 4 vai (D-213)", () => {
  it("CHỦ KHÓA nhận học viên bằng userIds", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1", email: "u1@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1" }]);
    vi.mocked(admitToClass).mockResolvedValue({
      admitted: ["u1"],
      skipped: [],
      inOtherClass: [],
    });
    prismaMock.notification.createMany.mockResolvedValue({ count: 1 });
    const res = await POST(req({ userIds: ["u1"] }), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data.admitted).toEqual(["u1"]);
    expect(admitToClass).toHaveBeenCalledWith({
      classId: "cls1",
      userIds: ["u1"],
      actorId: "t1",
      allowTransfer: false,
    });
    expect(prismaMock.notification.createMany).toHaveBeenCalled();
  });

  it("TRỢ GIẢNG ACCEPTED nhận được (S4: authorize theo courseId đã giải)", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1", email: "u1@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1" }]);
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "co1", role: "teacher", email: "co@x.com" },
    } as never);
    const res = await POST(req({ userIds: ["u1"] }), params);
    expect(res.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith(expect.anything(), "create", "class", {
      courseId: "c1",
    });
  });

  it("ADMIN nhận được", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1", email: "u1@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1" }]);
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "a1", role: "admin", email: "a@x.com" },
    } as never);
    expect((await POST(req({ userIds: ["u1"] }), params)).status).toBe(200);
  });

  it("HỌC VIÊN ⇒ 403", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    expect((await POST(req({ userIds: ["u1"] }), params)).status).toBe(403);
  });

  it("email of a teacher account ⇒ invited, no TEACHER_ACCOUNT rejection, no notification", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      { id: "t2", email: "teacher@x.com", role: "teacher" },
    ]);
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });
    const res = await POST(req({ emails: ["teacher@x.com"] }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.rejected).toEqual([]);
    expect(body.data.invited).toEqual(["teacher@x.com"]);
    expect(prismaMock.classInvite.createMany).toHaveBeenCalled();
    expect(createTransactionalNotification).not.toHaveBeenCalled();
    expect(admitToClass).toHaveBeenCalledWith(expect.objectContaining({ userIds: [] }));
  });

  it("teacher account that still has an Enrollment (role switched, D-374) ⇒ invited, not admitted", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u-t", email: "t@x.com", role: "teacher" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u-t" }]);
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });
    const res = await POST(req({ emails: ["t@x.com"] }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(admitToClass).toHaveBeenCalledWith(expect.objectContaining({ userIds: [] }));
    expect(body.data.admitted).toEqual([]);
    expect(body.data.invited).toEqual(["t@x.com"]);
    expect(prismaMock.classInvite.createMany).toHaveBeenCalled();
  });

  it("the enrollment query runs for a request whose only email is unknown (timing oracle defense)", async () => {
    prismaMock.user.findMany.mockResolvedValue([]);
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });

    const res = await POST(req({ emails: ["unknown@example.com"] }), params);
    expect(res.status).toBe(200);

    expect(prismaMock.enrollment.findMany).toHaveBeenCalledWith({
      where: { courseId: "c1", userId: { in: [] } },
      select: { userId: true },
    });
  });

  it("email casing does not matter: An@X.com matches an enrolled an@x.com", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1", email: "an@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1" }]);
    vi.mocked(admitToClass).mockResolvedValue({
      admitted: ["u1"],
      skipped: [],
      inOtherClass: [],
    });
    prismaMock.notification.createMany.mockResolvedValue({ count: 1 });
    const res = await POST(req({ emails: ["An@X.com"] }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: { in: ["an@x.com"] } } }),
    );
    expect(admitToClass).toHaveBeenCalledWith(expect.objectContaining({ userIds: ["u1"] }));
    expect(body.data.admitted).toEqual(["u1"]);
    expect(body.data.invited).toEqual([]);
    expect(prismaMock.classInvite.createMany).not.toHaveBeenCalled();
  });
  // F1 (D-289): userIds must reject teachers / non-enrolled — never create Enrollment for them.
  it("F1: userId tài khoản teacher ⇒ rejected, KHÔNG gọi admit với id đó (D-150)", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "co1", email: "co@x.com", role: "teacher" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "co1" }]);
    const res = await POST(req({ userIds: ["co1"] }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.rejected).toEqual([{ email: "co@x.com", reason: "TEACHER_ACCOUNT" }]);
    expect(body.data.admitted).toEqual([]);
    expect(admitToClass).toHaveBeenCalledWith(expect.objectContaining({ userIds: [] }));
  });

  it("F1: userId không thuộc khóa ⇒ rejected NOT_ENROLLED, không admit", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      { id: "stranger", email: "s@x.com", role: "student" },
    ]);
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    const res = await POST(req({ userIds: ["stranger"] }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.rejected).toEqual([{ email: "s@x.com", reason: "NOT_ENROLLED" }]);
    expect(admitToClass).toHaveBeenCalledWith(expect.objectContaining({ userIds: [] }));
  });

  it("F1: userId không tồn tại ⇒ rejected NOT_ENROLLED", async () => {
    prismaMock.user.findMany.mockResolvedValue([]);
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    const res = await POST(req({ userIds: ["ghost"] }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.rejected).toEqual([{ email: "", userId: "ghost", reason: "NOT_ENROLLED" }]);
    expect(admitToClass).toHaveBeenCalledWith(expect.objectContaining({ userIds: [] }));
  });

  it("F1: userId học viên đang ghi danh khóa ⇒ vẫn nhận được (không hồi quy)", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1", email: "u1@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1" }]);
    vi.mocked(admitToClass).mockResolvedValue({
      admitted: ["u1"],
      skipped: [],
      inOtherClass: [],
    });
    prismaMock.notification.createMany.mockResolvedValue({ count: 1 });
    const res = await POST(req({ userIds: ["u1"] }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.admitted).toEqual(["u1"]);
    expect(body.data.rejected).toEqual([]);
    expect(admitToClass).toHaveBeenCalledWith({
      classId: "cls1",
      userIds: ["u1"],
      actorId: "t1",
      allowTransfer: false,
    });
  });

  it("email chưa có tài khoản ⇒ invited (batch createMany)", async () => {
    prismaMock.user.findMany.mockResolvedValue([]);
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });
    const res = await POST(req({ emails: ["new@x.com"] }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.invited).toEqual(["new@x.com"]);
    expect(prismaMock.classInvite.createMany).toHaveBeenCalled();
    expect(prismaMock.classInvite.upsert).not.toHaveBeenCalled();
  });

  it("hết ghế ⇒ 403 FEATURE_LOCKED và KHÔNG tạo lời mời", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1", email: "s@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1" }]);
    vi.mocked(admitToClass).mockRejectedValue(
      new FeatureError("max_students_per_course", null, {
        message: "You have reached your plan limit",
        limit: 15,
        current: 15,
      }),
    );
    const res = await POST(req({ emails: ["s@x.com", "new@x.com"] }), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
    expect(body.limit).toBe(15);
    expect(body.current).toBe(15);
    expect(prismaMock.classInvite.createMany).not.toHaveBeenCalled();
    expect(prismaMock.classInvite.upsert).not.toHaveBeenCalled();
  });

  it("lớp ENDED ⇒ 409", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1", email: "u1@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1" }]);
    vi.mocked(admitToClass).mockRejectedValue(new DomainError("CLASS_ALREADY_ENDED", 409));
    expect((await POST(req({ userIds: ["u1"] }), params)).status).toBe(409);
  });

  it("classId không tồn tại ⇒ 404 trước authorize", async () => {
    vi.mocked(resolveClassCourse).mockRejectedValue(new DomainError("CLASS_NOT_FOUND", 404));
    expect((await POST(req({ userIds: ["u1"] }), params)).status).toBe(404);
    expect(requirePermission).not.toHaveBeenCalled();
  });

  it("body rỗng ⇒ 400", async () => {
    expect((await POST(req({}), params)).status).toBe(400);
  });

  // F5: bare req.json() throws SyntaxError → 500; must catch → {}.
  it("F5: body JSON hỏng ⇒ 400 (không 500)", async () => {
    const bad = new Request("http://x/api/classes/cls1/members", {
      method: "POST",
      body: "{not-json",
      headers: { "Content-Type": "application/json" },
    }) as never;
    expect((await POST(bad, params)).status).toBe(400);
  });

  // F3: invites must be all-or-nothing in one write, not N upserts.
  it("F3: email chưa có TK ⇒ createMany/updateMany trong transaction, không upsert từng email", async () => {
    prismaMock.user.findMany.mockResolvedValue([]);
    prismaMock.$transaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg === "function") return (arg as (c: unknown) => unknown)(prismaMock);
      return undefined;
    });
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 2 });
    const res = await POST(req({ emails: ["a@x.com", "b@x.com"] }), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data.invited).toEqual(["a@x.com", "b@x.com"]);
    expect(prismaMock.classInvite.upsert).not.toHaveBeenCalled();
    expect(prismaMock.classInvite.createMany).toHaveBeenCalled();
    expect(prismaMock.classInvite.updateMany).toHaveBeenCalled();
  });

  it("notification lỗi ⇒ vẫn 200 (best-effort), admit đã commit", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1", email: "u1@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1" }]);
    vi.mocked(admitToClass).mockResolvedValue({
      admitted: ["u1"],
      skipped: [],
      inOtherClass: [],
    });
    // After F3 notifications use createMany — cover failure path.
    prismaMock.notification.createMany.mockRejectedValue(new Error("push down"));
    const res = await POST(req({ userIds: ["u1"] }), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data.admitted).toEqual(["u1"]);
  });

  it("course null ⇒ ctaUrl /my-learning", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1", email: "u1@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1" }]);
    vi.mocked(admitToClass).mockResolvedValue({
      admitted: ["u1"],
      skipped: [],
      inOtherClass: [],
    });
    prismaMock.course.findUnique.mockResolvedValue(null);
    prismaMock.notification.createMany.mockResolvedValue({ count: 1 });
    const res = await POST(req({ userIds: ["u1"] }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.notification.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            userId: "u1",
            ctaUrl: "/my-learning",
          }),
        ],
      }),
    );
  });
});

describe("POST /api/classes/[id]/members — nhiều lớp (P3-8)", () => {
  it("không gửi transfer ⇒ em ở lớp khác thành rejected IN_OTHER_CLASS kèm tên lớp", async () => {
    prismaMock.user.findMany
      .mockResolvedValueOnce([{ id: "u1", email: "a@x.com", role: "student" }])
      .mockResolvedValueOnce([{ id: "u1", email: "a@x.com" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1" }]);
    vi.mocked(admitToClass).mockResolvedValue({
      admitted: [],
      skipped: [],
      inOtherClass: [{ userId: "u1", classId: "clsA", classTitle: "Lớp sáng" }],
    });

    const res = await POST(req({ emails: ["a@x.com"] }), params);

    expect(res.status).toBe(200);
    expect(admitToClass).toHaveBeenCalledWith(expect.objectContaining({ allowTransfer: false }));
    expect((await res.json()).data.rejected).toContainEqual({
      email: "a@x.com",
      userId: "u1",
      reason: "IN_OTHER_CLASS",
      classTitle: "Lớp sáng",
    });
  });

  it("transfer:true ⇒ admitToClass nhận allowTransfer:true", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1", email: "a@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1" }]);
    vi.mocked(admitToClass).mockResolvedValue({ admitted: ["u1"], skipped: [], inOtherClass: [] });

    const res = await POST(req({ userIds: ["u1"], transfer: true }), params);

    expect(res.status).toBe(200);
    expect(admitToClass).toHaveBeenCalledWith(expect.objectContaining({ allowTransfer: true }));
  });

  it("transfer không phải boolean ⇒ 400", async () => {
    expect((await POST(req({ userIds: ["u1"], transfer: "yes" }), params)).status).toBe(400);
  });
});

describe("POST /api/classes/[id]/members — H3: email chưa ghi danh chỉ nhận lời mời", () => {
  const asOwner = () =>
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "t1", role: "teacher", email: "t@x.com" },
    } as never);

  const asCoTeacher = () =>
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "co1", role: "teacher", email: "co@x.com" },
    } as never);

  const asAdmin = () =>
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "a1", role: "admin", email: "a@x.com" },
    } as never);

  const seedInvite = () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "s1", email: "s@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });
  };

  const seedAdmit = () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "s1", email: "s@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "s1" }]);
    vi.mocked(admitToClass).mockResolvedValue({ admitted: ["s1"], skipped: [], inOtherClass: [] });
    prismaMock.notification.createMany.mockResolvedValue({ count: 1 });
  };

  const failSeatsWhenAdmitting = () =>
    vi.mocked(admitToClass).mockImplementation(((args: { userIds?: string[] }) => {
      if ((args.userIds ?? []).length > 0) {
        return Promise.reject(
          new FeatureError("max_students_per_course", null, {
            message: "You have reached your plan limit",
            limit: 15,
            current: 15,
          }),
        );
      }
      return Promise.resolve({ admitted: [], skipped: [], inOtherClass: [] });
    }) as never);

  it("email of a student account NOT enrolled ⇒ invite, no admit, no enrollment created (owner)", async () => {
    asOwner();
    seedInvite();
    const res = await POST(req({ emails: ["s@x.com"] }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(admitToClass).toHaveBeenCalledWith(expect.objectContaining({ userIds: [] }));
    expect(admitToClass).not.toHaveBeenCalledWith(expect.objectContaining({ userIds: ["s1"] }));
    expect(body.data.admitted).toEqual([]);
    expect(body.data.invited).toEqual(["s@x.com"]);
    expect(prismaMock.classInvite.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [expect.objectContaining({ classId: "cls1", courseId: "c1", email: "s@x.com" })],
      }),
    );
    expect(createTransactionalNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "s1" }),
    );
  });

  it("email of a student account NOT enrolled ⇒ invite as co-teacher ACCEPTED", async () => {
    asCoTeacher();
    seedInvite();
    const res = await POST(req({ emails: ["s@x.com"] }), params);
    expect(res.status).toBe(200);
    expect(admitToClass).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: [], actorId: "co1" }),
    );
    expect(prismaMock.classInvite.createMany).toHaveBeenCalled();
    expect(createTransactionalNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "s1" }),
    );
  });

  it("email of a student account NOT enrolled ⇒ invite as admin", async () => {
    asAdmin();
    seedInvite();
    const res = await POST(req({ emails: ["s@x.com"] }), params);
    expect(res.status).toBe(200);
    expect(admitToClass).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: [], actorId: "a1" }),
    );
    expect(prismaMock.classInvite.createMany).toHaveBeenCalled();
  });

  it("email of an enrolled student ⇒ admitted (owner)", async () => {
    asOwner();
    seedAdmit();
    const res = await POST(req({ emails: ["s@x.com"] }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(admitToClass).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: ["s1"], actorId: "t1" }),
    );
    expect(body.data.admitted).toEqual(["s1"]);
    expect(body.data.invited).toEqual([]);
    expect(prismaMock.classInvite.createMany).not.toHaveBeenCalled();
  });

  it("email of an enrolled student ⇒ admitted as co-teacher ACCEPTED", async () => {
    asCoTeacher();
    seedAdmit();
    const res = await POST(req({ emails: ["s@x.com"] }), params);
    expect(res.status).toBe(200);
    expect(admitToClass).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: ["s1"], actorId: "co1" }),
    );
  });

  it("email of an enrolled student ⇒ admitted as admin", async () => {
    asAdmin();
    seedAdmit();
    const res = await POST(req({ emails: ["s@x.com"] }), params);
    expect(res.status).toBe(200);
    expect(admitToClass).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: ["s1"], actorId: "a1" }),
    );
  });

  it("three kinds of email get identical responses", async () => {
    const cases = [
      {
        email: "ghost@x.com",
        users: [] as Array<{ id: string; email: string; role: string }>,
        enrolled: [] as Array<{ userId: string }>,
      },
      {
        email: "s@x.com",
        users: [{ id: "s1", email: "s@x.com", role: "student" }],
        enrolled: [] as Array<{ userId: string }>,
      },
      {
        email: "t@x.com",
        users: [{ id: "t2", email: "t@x.com", role: "teacher" }],
        enrolled: [] as Array<{ userId: string }>,
      },
    ];
    const seen: Array<{ status: number; body: string }> = [];
    for (const c of cases) {
      resetPrismaMock();
      prismaMock.course.findUnique.mockResolvedValue({ title: "Toán", slug: "toan" });
      prismaMock.user.findMany.mockResolvedValue(c.users);
      prismaMock.enrollment.findMany.mockResolvedValue(c.enrolled);
      prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
      prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });
      const res = await POST(req({ emails: [c.email] }), params);
      const raw = JSON.stringify(await res.json())
        .split(c.email)
        .join("X");
      seen.push({ status: res.status, body: raw });
    }
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[2]).toEqual(seen[0]);
  });

  it("no seats: unknown email and not-enrolled student both 200", async () => {
    failSeatsWhenAdmitting();

    prismaMock.user.findMany.mockResolvedValue([]);
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });
    const unknown = await POST(req({ emails: ["ghost@x.com"] }), params);
    expect(unknown.status).toBe(200);
    expect((await unknown.json()).data.invited).toEqual(["ghost@x.com"]);

    resetPrismaMock();
    prismaMock.course.findUnique.mockResolvedValue({ title: "Toán", slug: "toan" });
    prismaMock.user.findMany.mockResolvedValue([{ id: "s1", email: "s@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });
    const notEnrolled = await POST(req({ emails: ["s@x.com"] }), params);
    expect(notEnrolled.status).toBe(200);
    expect((await notEnrolled.json()).data.invited).toEqual(["s@x.com"]);
  });

  it("no seats: enrolled student ⇒ 403 and no invites written", async () => {
    failSeatsWhenAdmitting();
    prismaMock.user.findMany.mockResolvedValue([{ id: "s1", email: "s@x.com", role: "student" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "s1" }]);
    const res = await POST(req({ emails: ["s@x.com", "ghost@x.com"] }), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
    expect(prismaMock.classInvite.createMany).not.toHaveBeenCalled();
    expect(prismaMock.classInvite.updateMany).not.toHaveBeenCalled();
  });

  it("rate limited ⇒ 429, nothing written", async () => {
    vi.mocked(enforceRateLimit).mockRejectedValue(new DomainError("RATE_LIMITED", 429));
    const res = await POST(req({ emails: ["s@x.com"] }), params);
    expect(res.status).toBe(429);
    expect(admitToClass).not.toHaveBeenCalled();
    expect(prismaMock.classInvite.createMany).not.toHaveBeenCalled();
    expect(prismaMock.notification.createMany).not.toHaveBeenCalled();
  });
});
