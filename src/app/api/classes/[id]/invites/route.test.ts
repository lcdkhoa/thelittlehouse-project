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
vi.mock("@/lib/class-route-guard", () => ({ resolveClassCourse: vi.fn() }));
vi.mock("@/lib/class-seats", () => ({
  assertSeatsAvailable: vi.fn(),
  withSerializableRetry: vi.fn((fn: () => unknown) => fn()),
}));
vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));
vi.mock("@/lib/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit");
  return { ...actual, enforceRateLimit: vi.fn() };
});

import { after } from "next/server";
import { AuthError, requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { assertSeatsAvailable } from "@/lib/class-seats";
import { DomainError } from "@/lib/domain-error";
import { createTransactionalNotification } from "@/lib/notifications";
import { enforceRateLimit } from "@/lib/rate-limit";
import { GET, POST as rawPOST } from "./route";

const POST: typeof rawPOST = async (...args) => {
  const res = await rawPOST(...args);
  await Promise.all(pendingAfter);
  pendingAfter = [];
  return res;
};

const params = { params: Promise.resolve({ id: "cls1" }) };
const req = (body?: unknown) =>
  new Request("http://x/api/classes/cls1/invites", {
    method: body ? "POST" : "GET",
    ...(body ? { body: JSON.stringify(body) } : {}),
  }) as never;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  pendingAfter = [];
  vi.mocked(resolveClassCourse).mockResolvedValue({ courseId: "c1" });
  vi.mocked(requirePermission).mockResolvedValue({
    user: { id: "t1", role: "teacher", email: "t@x.com" },
  } as never);
  vi.mocked(enforceRateLimit).mockResolvedValue(undefined);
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

  it("rate limit exceeded ⇒ 429 and nothing written", async () => {
    vi.mocked(enforceRateLimit).mockRejectedValue(new DomainError("Too many requests", 429));
    const res = await POST(req({ emails: ["a@x.com"] }), params);
    expect(res.status).toBe(429);
    expect(prismaMock.classInvite.createMany).not.toHaveBeenCalled();
  });

  it("schedules notification through after() without awaiting it before response", async () => {
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });
    prismaMock.user.findMany.mockResolvedValue([{ id: "u-invitee", role: "student" }]);

    const res = await rawPOST(req({ emails: ["known@x.com"] }), params);
    expect(res.status).toBe(201);
    expect(after).toHaveBeenCalledOnce();
    expect(createTransactionalNotification).not.toHaveBeenCalled();

    await Promise.all(pendingAfter);
    pendingAfter = [];
    expect(createTransactionalNotification).toHaveBeenCalledOnce();
  });

  it("creates invite row for a teacher email but sends no notification", async () => {
    prismaMock.classInvite.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classInvite.createMany.mockResolvedValue({ count: 1 });
    prismaMock.user.findMany.mockResolvedValue([{ id: "t-other", role: "teacher" }]);

    const res = await POST(req({ emails: ["teacher@x.com"] }), params);
    expect(res.status).toBe(201);
    expect(prismaMock.classInvite.createMany).toHaveBeenCalled();
    expect(createTransactionalNotification).not.toHaveBeenCalled();
  });
});
