import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return {
    AuthError,
    requireAuth: vi.fn(),
    requirePermission: vi.fn(),
    assertLearner: vi.fn(),
  };
});

vi.mock("@/lib/course-access", () => ({ getCourseViewAccess: vi.fn() }));
vi.mock("@/lib/share-access", () => ({ resolveSharedCourse: vi.fn() }));
vi.mock("@/lib/cert-service", () => ({ isCourseComplete: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));
// Lớp OPEN của khóa (epic Class/Cohort pha 1). Mọi ghi danh tự do phải mang
// classId của nó — cột này NOT NULL sau migration contract.
vi.mock("@/lib/class-service", () => ({ getOrCreateOpenClass: vi.fn(async () => "cls-open") }));

import { DELETE, POST } from "./route";
import { AuthError, assertLearner, requireAuth, requirePermission } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { isCourseComplete } from "@/lib/cert-service";
import { createTransactionalNotification } from "@/lib/notifications";
import { getOrCreateOpenClass } from "@/lib/class-service";
import { resolveSharedCourse } from "@/lib/share-access";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedGetAccess = vi.mocked(getCourseViewAccess);
const mockedIsCourseComplete = vi.mocked(isCourseComplete);
const mockedNotify = vi.mocked(createTransactionalNotification);
const mockedOpenClass = vi.mocked(getOrCreateOpenClass);
const mockedResolveSharedCourse = vi.mocked(resolveSharedCourse);

const student = { id: "u-student", role: "student", email: "s@x.com" };
const admin = { id: "u-admin", role: "admin", email: "a@x.com" };

function makeReq(url = "http://test/api/courses/c1/enroll"): NextRequest {
  return { headers: new Headers(), url, json: async () => ({}) } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedOpenClass.mockResolvedValue("cls-open");
  mockedResolveSharedCourse.mockResolvedValue(null);
  prismaMock.enrollment.upsert.mockResolvedValue({ id: "e1", courseId: "c1" });
});

// ── POST — ghi danh tự do (§5.1) ─────────────────────────────────────────────
// Pha 2 bỏ HẲN mọi phép kiểm sức chứa ở đây. Tiền gắn với DỊCH VỤ (roster, sổ
// điểm, chấm bài), không gắn với việc có bao nhiêu người xem khóa (Đ3): ghế chỉ
// bị tiêu khi giáo viên NHẬN học viên vào một lớp MANAGED, hoặc khi học viên
// chấp nhận `ClassInvite`.
describe("POST /api/courses/[id]/enroll", () => {
  it("ghi danh tự do KHÔNG kiểm sức chứa — lớp OPEN không có trần", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);
    // Khóa đã có 10000 người học tự do: vẫn nhận thêm.
    prismaMock.enrollment.count.mockResolvedValue(10000);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ success: true, data: { id: "e1", courseId: "c1" } });
    expect(prismaMock.enrollment.upsert).toHaveBeenCalledOnce();
  });

  it("không còn đọc tier / trần của chủ khóa trên đường ghi danh", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);

    await POST(makeReq(), params);

    // Không còn khối sức chứa ⇒ không còn lượt đọc Course để lấy owner.tier,
    // và không còn transaction Serializable đếm-rồi-ghi.
    expect(prismaMock.course.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("ghi danh tự do luôn rơi vào lớp OPEN của khóa", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);

    await POST(makeReq(), params);

    expect(mockedOpenClass).toHaveBeenCalledWith("c1");
    expect(prismaMock.enrollment.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          userId: "u-student",
          courseId: "c1",
          classId: "cls-open",
          classJoinedAt: expect.any(Date),
        }),
      }),
    );
  });

  it("ghi danh lại KHÔNG đá học viên ra khỏi lớp MANAGED (update rỗng)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);
    prismaMock.enrollment.upsert.mockResolvedValue({ id: "e-cu", courseId: "c1" });

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(201);
    expect(prismaMock.enrollment.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: {} }),
    );
  });

  it("không còn thông báo cảnh báo 80%/100% cho chủ khóa", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);

    await POST(makeReq(), params);

    expect(mockedNotify).not.toHaveBeenCalled();
  });

  // ── 4 vai (D-213) ──────────────────────────────────────────────────────────
  it("HỌC VIÊN ghi danh được", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);

    expect((await POST(makeReq(), params)).status).toBe(201);
  });

  it("GIÁO VIÊN (chủ khóa hoặc trợ giảng) ⇒ 403 — assertLearner, D-150", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    mockedAssertLearner.mockImplementationOnce(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(403);
    expect(prismaMock.enrollment.upsert).not.toHaveBeenCalled();
  });

  it("ADMIN ghi danh được vào khóa của người khác", async () => {
    mockedRequireAuth.mockResolvedValue(admin as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
    prismaMock.enrollment.upsert.mockResolvedValue({ id: "e-admin", courseId: "c1" });

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(201);
    expect((await res.json()).data.id).toBe("e-admin");
  });

  // ── Quyền xem: ghi danh bám mức OVERVIEW, không phải CONTENT (Task 7) ──────
  it("khóa PRIVATE: người được MỜI ghi danh ĐƯỢC dù chưa xem được nội dung", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    // Đúng hình dạng sau khi tách canView (overview) / canViewContent: được mời
    // thì xem được trang giới thiệu nhưng CHƯA xem được bài — và ghi danh chính
    // là đường để họ tự cứu. Bám nhầm canViewContent ở đây là khoá chết tính
    // năng chia sẻ khóa PRIVATE.
    mockedGetAccess.mockResolvedValue({
      canView: true,
      canViewContent: false,
      isOwnerOrAdmin: false,
    } as never);

    expect((await POST(makeReq(), params)).status).toBe(201);
  });

  it("khóa DRAFT / người ngoài ⇒ 404", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: false, isOwnerOrAdmin: false } as never);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(404);
    expect(prismaMock.enrollment.upsert).not.toHaveBeenCalled();
  });

  it("khóa không tồn tại ⇒ 404", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue(null as never);

    expect((await POST(makeReq(), params)).status).toBe(404);
  });

  it("chưa đăng nhập ⇒ 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ success: false, error: "Authentication required" });
  });

  // Link chia sẻ "Bất kỳ ai có link" (2026-08-16). D-233 đã chốt token hợp lệ
  // ĐỨNG THAY một lời mời, nhưng trước đây điều đó chỉ đúng với khách vô danh —
  // người vừa đăng nhập không còn đường nào để tự ghi danh và 404.
  describe("kèm ?share=", () => {
    const noAccess = { canView: false, isOwnerOrAdmin: false } as never;

    it("học sinh KHÔNG được mời vẫn ghi danh được khi token hợp lệ", async () => {
      mockedRequireAuth.mockResolvedValue(student as never);
      mockedGetAccess.mockResolvedValue(noAccess);
      mockedResolveSharedCourse.mockResolvedValue({
        courseId: "c1",
        slug: "c1",
        visibility: "PRIVATE",
      });

      const res = await POST(makeReq("http://test/api/courses/c1/enroll?share=tok"), params);

      expect(res.status).toBe(201);
      expect(mockedResolveSharedCourse).toHaveBeenCalledWith("c1", "tok");
      expect(prismaMock.enrollment.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_courseId: { userId: "u-student", courseId: "c1" } },
          update: {},
        }),
      );
    });

    it("token sai / đã xoay vòng ⇒ vẫn 404, không ghi danh", async () => {
      mockedRequireAuth.mockResolvedValue(student as never);
      mockedGetAccess.mockResolvedValue(noAccess);
      mockedResolveSharedCourse.mockResolvedValue(null);

      const res = await POST(makeReq("http://test/api/courses/c1/enroll?share=sai"), params);

      expect(res.status).toBe(404);
      expect(prismaMock.enrollment.upsert).not.toHaveBeenCalled();
    });

    // `assertLearner` ném 403 cho vai teacher — token KHÔNG được lách chốt đó.
    it("giáo viên có token vẫn bị chặn ghi danh", async () => {
      mockedRequireAuth.mockResolvedValue({
        id: "u-t",
        role: "teacher",
        email: "t@x.com",
      } as never);
      // `Once`, KHÔNG phải `mockImplementation`: `vi.clearAllMocks()` chỉ xoá
      // lời gọi chứ GIỮ implementation, nên một implementation dán vĩnh viễn sẽ
      // rò sang các test sau và làm chúng đỏ ở chỗ không liên quan.
      mockedAssertLearner.mockImplementationOnce(() => {
        throw new AuthError(403, "Teachers cannot participate in courses as learners");
      });
      mockedResolveSharedCourse.mockResolvedValue({
        courseId: "c1",
        slug: "c1",
        visibility: "PRIVATE",
      });

      const res = await POST(makeReq("http://test/api/courses/c1/enroll?share=tok"), params);

      expect(res.status).toBe(403);
      expect(prismaMock.enrollment.upsert).not.toHaveBeenCalled();
    });

    it("không có ?share= thì đường cũ không đổi — không được mời ⇒ 404, không hỏi DB token", async () => {
      mockedRequireAuth.mockResolvedValue(student as never);
      mockedGetAccess.mockResolvedValue(noAccess);

      const res = await POST(makeReq(), params);

      expect(res.status).toBe(404);
      expect(mockedResolveSharedCourse).not.toHaveBeenCalled();
    });

    // Khoá không tồn tại vẫn 404 kể cả khi có token — không lộ sự tồn tại.
    it("khoá không tồn tại ⇒ 404 dù có token", async () => {
      mockedRequireAuth.mockResolvedValue(student as never);
      mockedGetAccess.mockResolvedValue(null as never);
      mockedResolveSharedCourse.mockResolvedValue({
        courseId: "c1",
        slug: "c1",
        visibility: "PRIVATE",
      });

      const res = await POST(makeReq("http://test/api/courses/c1/enroll?share=tok"), params);

      expect(res.status).toBe(404);
      expect(prismaMock.enrollment.upsert).not.toHaveBeenCalled();
    });
  });
});

describe("DELETE /api/courses/[id]/enroll", () => {
  it("self-unenrolls a learner who has not completed the course", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    mockedIsCourseComplete.mockResolvedValue(false);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.course.findUnique.mockResolvedValue({
      title: "C",
      ownerId: "u-owner",
      teachers: [],
    });
    prismaMock.user.findUnique.mockResolvedValue({ name: "Stu" });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { removed: true } });
    expect(prismaMock.enrollment.deleteMany).toHaveBeenCalledOnce();
  });

  it("refuses (409) to unenroll from a completed course", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue({ revoked: false });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(409);
    expect(prismaMock.enrollment.deleteMany).not.toHaveBeenCalled();
  });

  it("lets staff remove another learner (requirePermission gate)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.course.findUnique.mockResolvedValue({ title: "C" });

    const res = await DELETE(makeReq("http://test/api/courses/c1/enroll?userId=u-victim"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { removed: true } });
    expect(mockedRequirePermission).toHaveBeenCalledOnce();
  });

  it("maps staff-removal RBAC denial to 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await DELETE(makeReq("http://test/api/courses/c1/enroll?userId=u-victim"), params);
    expect(res.status).toBe(403);
  });

  it("treats ?userId=<self> as a normal self-unenroll, not staff removal", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    mockedIsCourseComplete.mockResolvedValue(false);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.course.findUnique.mockResolvedValue({ title: "C", ownerId: null, teachers: [] });
    prismaMock.user.findUnique.mockResolvedValue({ name: "Stu" });

    const res = await DELETE(
      makeReq(`http://test/api/courses/c1/enroll?userId=${student.id}`),
      params,
    );

    expect(res.status).toBe(200);
    expect(mockedRequirePermission).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.deleteMany).toHaveBeenCalledOnce();
  });

  it("returns removed:false for staff removal when the learner wasn't enrolled", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 0 });

    const res = await DELETE(makeReq("http://test/api/courses/c1/enroll?userId=u-victim"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { removed: false } });
    expect(mockedNotify).not.toHaveBeenCalled();
  });

  it("staff removal skips the notification when the course is gone", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.course.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq("http://test/api/courses/c1/enroll?userId=u-victim"), params);

    expect(res.status).toBe(200);
    expect(mockedNotify).not.toHaveBeenCalled();
  });

  it("staff removal still succeeds when the student notification throws (best-effort)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.course.findUnique.mockResolvedValue({ title: "C" });
    mockedNotify.mockRejectedValueOnce(new Error("notify failed"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await DELETE(makeReq("http://test/api/courses/c1/enroll?userId=u-victim"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { removed: true } });
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("returns removed:false for self-unenroll when there was no enrollment", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { removed: false } });
    expect(prismaMock.enrollment.deleteMany).not.toHaveBeenCalled();
  });

  it("does not block unenroll on a revoked certificate (falls through to isCourseComplete)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue({ revoked: true });
    mockedIsCourseComplete.mockResolvedValue(false);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.course.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
    expect(prismaMock.enrollment.deleteMany).toHaveBeenCalledOnce();
  });

  it("refuses (409) when isCourseComplete is true even with no certificate row", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    mockedIsCourseComplete.mockResolvedValue(true);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(409);
    expect(prismaMock.enrollment.deleteMany).not.toHaveBeenCalled();
  });

  it("skips the teacher-team notification when the course is gone", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    mockedIsCourseComplete.mockResolvedValue(false);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.course.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
    expect(mockedNotify).not.toHaveBeenCalled();
  });

  it("self-unenroll still succeeds when the teacher-team notification throws (best-effort)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    mockedIsCourseComplete.mockResolvedValue(false);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.course.findUnique.mockResolvedValue({
      title: "C",
      ownerId: "u-owner",
      teachers: [{ userId: "u-coteacher" }],
    });
    prismaMock.user.findUnique.mockResolvedValue({ name: null });
    mockedNotify.mockRejectedValue(new Error("notify failed"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { removed: true } });
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });

  // H1: roster reads ClassMembership (leftAt: null). Unenroll must close membership
  // or the learner stays as a "ghost" on the roster forever.
  it("staff gỡ học viên khỏi khóa ⇒ đóng leftAt của MỌI ClassMembership đang mở của em đó trong khóa", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.course.findUnique.mockResolvedValue({ title: "C" });

    const res = await DELETE(makeReq("http://test/api/courses/c1/enroll?userId=u-ghost"), params);

    expect(res.status).toBe(200);
    expect(prismaMock.classMembership.updateMany).toHaveBeenCalledWith({
      where: { courseId: "c1", userId: "u-ghost", leftAt: null },
      data: { leftAt: expect.any(Date) },
    });
  });

  it("học viên tự huỷ ghi danh ⇒ cũng đóng leftAt", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    mockedIsCourseComplete.mockResolvedValue(false);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.course.findUnique.mockResolvedValue({ title: "C", ownerId: null, teachers: [] });
    prismaMock.user.findUnique.mockResolvedValue({ name: "Stu" });

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
    expect(prismaMock.classMembership.updateMany).toHaveBeenCalledWith({
      where: { courseId: "c1", userId: "u-student", leftAt: null },
      data: { leftAt: expect.any(Date) },
    });
  });
});
