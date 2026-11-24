import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requirePermission: vi.fn() };
});
vi.mock("@/lib/class-lifecycle", () => ({ resetLearnerProgress: vi.fn() }));
vi.mock("@/lib/class-route-guard", () => ({ resolveClassCourse: vi.fn() }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { logAdminAction } from "@/lib/admin-audit";
import { AuthError, requirePermission } from "@/lib/auth";
import { resetLearnerProgress } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { DomainError } from "@/lib/domain-error";
import { POST } from "./route";

const params = { params: Promise.resolve({ id: "cls1" }) };
const req = (body: unknown) =>
  new Request("http://x/api/classes/cls1/reset-progress", {
    method: "POST",
    body: JSON.stringify(body),
  }) as never;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(resolveClassCourse).mockResolvedValue({ courseId: "c1" });
  vi.mocked(requirePermission).mockResolvedValue({
    user: { id: "t1", role: "teacher", email: "t@x.com" },
  } as never);
  vi.mocked(resetLearnerProgress).mockResolvedValue({
    progress: 2,
    attempts: 1,
    unlocks: 0,
    videoWatches: 9,
    activities: 8,
  });
  prismaMock.user.findUnique.mockResolvedValue({ email: "s@x.com" });
  // Default: learner belongs to the course (enrollment present).
  prismaMock.enrollment.findFirst.mockResolvedValue({ id: "e1" });
  prismaMock.classMembership.findFirst.mockResolvedValue(null);
});

describe("POST /api/classes/[id]/reset-progress — 4 vai (D-213)", () => {
  it("CHỦ KHÓA đặt lại được + ghi audit đúng action/resource", async () => {
    const res = await POST(req({ userId: "u1" }), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({
      progress: 2,
      attempts: 1,
      unlocks: 0,
      videoWatches: 9,
      activities: 8,
    });
    expect(resetLearnerProgress).toHaveBeenCalledWith({ courseId: "c1", userId: "u1" });
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "class.progress.reset",
        resource: "class",
        targetId: "u1",
        targetLabel: "s@x.com",
        detail: expect.objectContaining({ courseId: "c1", classId: "cls1", videoWatches: 9 }),
      }),
    );
  });

  it("TRỢ GIẢNG ACCEPTED đặt lại được", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "co1", role: "teacher", email: "co@x.com" },
    } as never);
    expect((await POST(req({ userId: "u1" }), params)).status).toBe(200);
  });

  it("ADMIN đặt lại được", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "a1", role: "admin", email: "a@x.com" },
    } as never);
    expect((await POST(req({ userId: "u1" }), params)).status).toBe(200);
  });

  it("HỌC VIÊN ⇒ 403", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    expect((await POST(req({ userId: "u1" }), params)).status).toBe(403);
  });

  it("userId thiếu ⇒ 400", async () => {
    expect((await POST(req({}), params)).status).toBe(400);
  });

  it("classId không tồn tại ⇒ 404", async () => {
    vi.mocked(resolveClassCourse).mockRejectedValue(new DomainError("CLASS_NOT_FOUND", 404));
    expect((await POST(req({ userId: "u1" }), params)).status).toBe(404);
  });

  it("F5: body JSON hỏng ⇒ 400 (không 500)", async () => {
    const bad = new Request("http://x/api/classes/cls1/reset-progress", {
      method: "POST",
      body: "{bad",
      headers: { "Content-Type": "application/json" },
    }) as never;
    expect((await POST(bad, params)).status).toBe(400);
  });

  it("target user không tìm thấy ⇒ audit targetLabel null", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await POST(req({ userId: "ghost" }), params);
    expect(res.status).toBe(200);
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ targetId: "ghost", targetLabel: null }),
    );
  });

  it("userId lạ (không enrollment / membership) ⇒ 404, không gọi resetLearnerProgress", async () => {
    prismaMock.enrollment.findFirst.mockResolvedValue(null);
    prismaMock.classMembership.findFirst.mockResolvedValue(null);

    const res = await POST(req({ userId: "u-stranger" }), params);
    expect(res.status).toBe(404);
    expect(resetLearnerProgress).not.toHaveBeenCalled();
  });
});
