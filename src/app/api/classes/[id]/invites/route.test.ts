import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requirePermission: vi.fn() };
});
vi.mock("@/lib/class-route-guard", () => ({ resolveClassCourse: vi.fn() }));
vi.mock("@/lib/class-seats", () => ({
  assertSeatsAvailable: vi.fn(),
  withSerializableRetry: vi.fn((fn: () => unknown) => fn()),
}));
vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));

import { AuthError, requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { assertSeatsAvailable } from "@/lib/class-seats";
import { DomainError } from "@/lib/domain-error";
import { createTransactionalNotification } from "@/lib/notifications";
import { GET, POST } from "./route";

const params = { params: Promise.resolve({ id: "cls1" }) };
const req = (body?: unknown) =>
  new Request("http://x/api/classes/cls1/invites", {
    method: body ? "POST" : "GET",
    ...(body ? { body: JSON.stringify(body) } : {}),
  }) as never;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(resolveClassCourse).mockResolvedValue({ courseId: "c1" });
  vi.mocked(requirePermission).mockResolvedValue({
    user: { id: "t1", role: "teacher", email: "t@x.com" },
  } as never);
  prismaMock.class.findUnique.mockResolvedValue({ kind: "MANAGED", status: "ACTIVE" });
  prismaMock.user.findMany.mockResolvedValue([]);
  prismaMock.course.findUnique.mockResolvedValue({ title: "Course" });
});

describe("GET /api/classes/[id]/invites — 4 vai (D-213)", () => {
  it("CHỦ KHÓA xem được danh sách", async () => {
    prismaMock.classInvite.findMany.mockResolvedValue([
      { id: "inv1", email: "s@x.com", status: "PENDING" },
    ]);
    const res = await GET(req(), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toHaveLength(1);
  });

  it("TRỢ GIẢNG ACCEPTED xem được", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "co1", role: "teacher", email: "co@x.com" },
    } as never);
    prismaMock.classInvite.findMany.mockResolvedValue([]);
    expect((await GET(req(), params)).status).toBe(200);
  });

  it("ADMIN xem được", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "a1", role: "admin", email: "a@x.com" },
    } as never);
    prismaMock.classInvite.findMany.mockResolvedValue([]);
    expect((await GET(req(), params)).status).toBe(200);
  });

  it("HỌC VIÊN ⇒ 403", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    expect((await GET(req(), params)).status).toBe(403);
  });
});

describe("POST /api/classes/[id]/invites — 4 vai + không tiêu ghế", () => {
  it("CHỦ KHÓA tạo lời mời ⇒ 201, KHÔNG gọi assertSeatsAvailable", async () => {
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });
    const res = await POST(req({ emails: ["new@x.com"] }), params);
    expect(res.status).toBe(201);
    expect((await res.json()).data.invited).toEqual(["new@x.com"]);
    expect(assertSeatsAvailable).not.toHaveBeenCalled();
    expect(prismaMock.classInvite.createMany).toHaveBeenCalled();
    expect(prismaMock.classInvite.upsert).not.toHaveBeenCalled();
  });

  it("email đã có tài khoản ⇒ bắn thông báo transactional (CTA /my-learning)", async () => {
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });
    prismaMock.user.findMany.mockResolvedValue([{ id: "u-invitee" }]);
    prismaMock.course.findUnique.mockResolvedValue({ title: "Algebra" });

    const res = await POST(req({ emails: ["known@x.com"] }), params);
    expect(res.status).toBe(201);
    expect(createTransactionalNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u-invitee",
        ctaUrl: "/my-learning",
        data: { courseId: "c1", classId: "cls1" },
      }),
    );
  });

  it("TRỢ GIẢNG ACCEPTED tạo được", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "co1", role: "teacher", email: "co@x.com" },
    } as never);
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });
    expect((await POST(req({ emails: ["a@x.com"] }), params)).status).toBe(201);
  });

  it("ADMIN tạo được", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "a1", role: "admin", email: "a@x.com" },
    } as never);
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });
    expect((await POST(req({ emails: ["a@x.com"] }), params)).status).toBe(201);
  });

  it("HỌC VIÊN ⇒ 403", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    expect((await POST(req({ emails: ["a@x.com"] }), params)).status).toBe(403);
  });

  it("emails rỗng ⇒ 400", async () => {
    expect((await POST(req({ emails: [] }), params)).status).toBe(400);
  });

  it("F5: body JSON hỏng ⇒ 400", async () => {
    const bad = new Request("http://x/api/classes/cls1/invites", {
      method: "POST",
      body: "{bad",
      headers: { "Content-Type": "application/json" },
    }) as never;
    expect((await POST(bad, params)).status).toBe(400);
  });

  it("lớp ENDED ⇒ 409, không tạo lời mời", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ kind: "MANAGED", status: "ENDED" });
    const res = await POST(req({ emails: ["a@x.com"] }), params);
    expect(res.status).toBe(409);
    expect(prismaMock.classInvite.createMany).not.toHaveBeenCalled();
  });

  it("classId không tồn tại ⇒ 404", async () => {
    vi.mocked(resolveClassCourse).mockRejectedValue(new DomainError("CLASS_NOT_FOUND", 404));
    expect((await POST(req({ emails: ["a@x.com"] }), params)).status).toBe(404);
  });
});
