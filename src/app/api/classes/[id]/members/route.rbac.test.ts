import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Real RBAC through requirePermission + resolveClassCourse (D-213 / F8).
 * Mocks only session + Prisma + admit side-effects — not the chokepoint itself.
 */
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { mockGetSession } = vi.hoisted(() => ({ mockGetSession: vi.fn() }));
vi.mock("@/lib/auth-server", () => ({
  auth: { api: { getSession: mockGetSession } },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));
vi.mock("@/lib/class-lifecycle", () => ({ admitToClass: vi.fn() }));

import { admitToClass } from "@/lib/class-lifecycle";
import { POST } from "./route";

const params = { params: Promise.resolve({ id: "cls1" }) };
const req = (body: unknown) =>
  new Request("http://x/api/classes/cls1/members", {
    method: "POST",
    body: JSON.stringify(body),
  }) as never;

function session(overrides: Record<string, unknown> = {}) {
  return {
    user: {
      id: "actor1",
      email: "actor@x.com",
      role: "teacher",
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
      ...overrides,
    },
  };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  // S4: courseId resolved FROM classId
  prismaMock.class.findUnique.mockResolvedValue({ courseId: "c1" });
  prismaMock.user.findMany.mockResolvedValue([{ id: "u1", email: "u1@x.com", role: "student" }]);
  prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1" }]);
  prismaMock.course.findUnique.mockResolvedValue({ title: "Toán", slug: "toan" });
  prismaMock.notification.createMany.mockResolvedValue({ count: 1 });
  vi.mocked(admitToClass).mockResolvedValue({
    admitted: ["u1"],
    skipped: [],
    inOtherClass: [],
  });
});

describe("POST /api/classes/[id]/members — RBAC thật (không mock requirePermission)", () => {
  it("trợ giảng PENDING ⇒ 403, không admit", async () => {
    mockGetSession.mockResolvedValue(session({ id: "co-pending" }));
    // courseTeamRole: not owner + PENDING membership
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "owner1" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue({ status: "PENDING" });

    const res = await POST(req({ userIds: ["u1"] }), params);
    expect(res.status).toBe(403);
    expect(admitToClass).not.toHaveBeenCalled();
  });

  it("trợ giảng ACCEPTED ⇒ 200, admit chạy", async () => {
    mockGetSession.mockResolvedValue(session({ id: "co-ok" }));
    // First findUnique = resolveClassCourse's class row; courseTeamRole also
    // hits course.findUnique — prisma mock returns last mockResolvedValue for
    // all calls unless we sequence. Use mockImplementation.
    prismaMock.class.findUnique.mockResolvedValue({ courseId: "c1" });
    prismaMock.course.findUnique
      .mockResolvedValueOnce({ ownerId: "owner1" }) // courseTeamRole
      .mockResolvedValueOnce({ title: "Toán", slug: "toan" }); // notification course
    prismaMock.courseTeacher.findUnique.mockResolvedValue({ status: "ACCEPTED" });

    const res = await POST(req({ userIds: ["u1"] }), params);
    expect(res.status).toBe(200);
    expect(admitToClass).toHaveBeenCalledWith(
      expect.objectContaining({ classId: "cls1", userIds: ["u1"], actorId: "co-ok" }),
    );
  });

  it("giáo viên khóa khác ⇒ 403 (IDOR S4: courseId lấy từ classId)", async () => {
    mockGetSession.mockResolvedValue(session({ id: "other-teacher" }));
    prismaMock.class.findUnique.mockResolvedValue({ courseId: "c1" });
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "owner1" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue(null);

    const res = await POST(req({ userIds: ["u1"] }), params);
    expect(res.status).toBe(403);
    expect(admitToClass).not.toHaveBeenCalled();
  });
});

describe("POST /api/classes/[id]/members — chuyển lớp `transfer: true` (P3-8), RBAC thật", () => {
  const moveReq = () => req({ userIds: ["u1"], transfer: true });

  it("HỌC SINH ⇒ 403, không ai bị chuyển", async () => {
    mockGetSession.mockResolvedValue(session({ id: "stu1", role: "student" }));
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "owner1" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue(null);

    const res = await POST(moveReq(), params);
    expect(res.status).toBe(403);
    expect(admitToClass).not.toHaveBeenCalled();
  });

  it("trợ giảng PENDING ⇒ 403, không ai bị chuyển", async () => {
    mockGetSession.mockResolvedValue(session({ id: "co-pending" }));
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "owner1" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue({ status: "PENDING" });

    const res = await POST(moveReq(), params);
    expect(res.status).toBe(403);
    expect(admitToClass).not.toHaveBeenCalled();
  });

  it("giáo viên khoá khác ⇒ 403 (IDOR S4)", async () => {
    mockGetSession.mockResolvedValue(session({ id: "other-teacher" }));
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "owner1" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue(null);

    const res = await POST(moveReq(), params);
    expect(res.status).toBe(403);
    expect(admitToClass).not.toHaveBeenCalled();
  });

  it.each([
    ["CHỦ KHOÁ", { id: "owner1" }, { ownerId: "owner1" }, null],
    ["trợ giảng ACCEPTED", { id: "co-ok" }, { ownerId: "owner1" }, { status: "ACCEPTED" }],
    ["ADMIN", { id: "admin1", role: "admin" }, { ownerId: "owner1" }, null],
  ])("%s ⇒ 200, yêu cầu chuyển lớp tới được admitToClass", async (_label, user, course, team) => {
    mockGetSession.mockResolvedValue(session(user));
    prismaMock.course.findUnique
      .mockResolvedValueOnce(course)
      .mockResolvedValue({ title: "Toán", slug: "toan" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue(team);

    const res = await POST(moveReq(), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data.admitted).toEqual(["u1"]);
    expect(admitToClass).toHaveBeenCalledWith(
      expect.objectContaining({ classId: "cls1", userIds: ["u1"], allowTransfer: true }),
    );
  });

  it("không gửi `transfer` ⇒ admitToClass nhận allowTransfer=false (ô email không kéo em khỏi lớp khác)", async () => {
    mockGetSession.mockResolvedValue(session({ id: "owner1" }));
    prismaMock.course.findUnique
      .mockResolvedValueOnce({ ownerId: "owner1" })
      .mockResolvedValue({ title: "Toán", slug: "toan" });

    const res = await POST(req({ userIds: ["u1"] }), params);
    expect(res.status).toBe(200);
    expect(admitToClass).toHaveBeenCalledWith(expect.objectContaining({ allowTransfer: false }));
  });
});
