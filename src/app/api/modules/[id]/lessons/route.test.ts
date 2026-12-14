import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-handler tests for POST /api/modules/[id]/lessons.
 * Mocked seams: prisma, auth (real AuthError), entitlements (requireWithin),
 * course-access (getModuleContext).
 */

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
  return { AuthError, requirePermission: vi.fn() };
});

vi.mock("@/lib/entitlements", () => ({
  requireWithin: vi.fn(),
  requireWithinForTier: vi.fn(),
}));

vi.mock("@/lib/course-access", () => ({ getModuleContext: vi.fn() }));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { requireWithin, requireWithinForTier } from "@/lib/entitlements";
import { getModuleContext } from "@/lib/course-access";
import { FEATURES } from "@/configs/features";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedRequireWithin = vi.mocked(requireWithin);
const mockedRequireWithinForTier = vi.mocked(requireWithinForTier);
const mockedGetModuleContext = vi.mocked(getModuleContext);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "m1" }) };
const moduleCtx = { moduleId: "m1", courseId: "c1", ownerId: "u-owner", ownerTier: "ultra" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/modules/[id]/lessons", () => {
  it("creates a READING lesson and returns 201 (no assignment quota gate)", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.create.mockResolvedValue({ id: "l1", title: "Intro" });

    const res = await POST(makeReq({ title: "Intro", type: "READING" }), params);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe("l1");
    expect(mockedRequireWithin).not.toHaveBeenCalled();
    expect(prismaMock.lesson.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ moduleId: "m1" }) }),
    );
  });

  it("bài học mới được đóng dấu bodyIndexedAt NGAY — thân rỗng thì chắc chắn 0 ref", async () => {
    // Cầu chì của bất biến #5 (spec §7). Thiếu dấu này thì mỗi lần một giáo viên
    // tạo bài học là cầu chì của họ mở lại và cả thư viện media về nhãn
    // "Không xác định" cho tới khi họ lưu thân bài đó.
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.create.mockResolvedValue({ id: "l1", title: "Intro" });

    await POST(makeReq({ title: "Intro", type: "READING" }), params);

    expect(prismaMock.lesson.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ bodyIndexedAt: expect.any(Date) }),
    });
  });

  it("gates an ASSIGNMENT lesson through the max_assignments_per_course quota", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.count.mockResolvedValue(3);
    prismaMock.lesson.create.mockResolvedValue({ id: "l2", title: "HW" });

    const res = await POST(makeReq({ title: "HW", type: "ASSIGNMENT" }), params);

    expect(res.status).toBe(201);
    expect(prismaMock.lesson.count).toHaveBeenCalledWith({
      where: { module: { courseId: "c1" }, type: "ASSIGNMENT" },
    });
    expect(mockedRequireWithinForTier).toHaveBeenCalledOnce();
  });

  it("gates the ASSIGNMENT quota on the course OWNER's tier, not the acting co-teacher's (D-203)", async () => {
    // An ACCEPTED co-teacher passes requirePermission (courseId, no requireOwner),
    // so the assignment cap must resolve on the owner's plan — never the actor's.
    // Otherwise a free co-teacher is blocked from adding assignments the Ultra
    // owner paid for, and an Ultra co-teacher can exceed a Premium owner's cap.
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never); // ownerTier: "ultra"
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.count.mockResolvedValue(3);
    prismaMock.lesson.create.mockResolvedValue({ id: "l2", title: "HW" });

    await POST(makeReq({ title: "HW", type: "ASSIGNMENT" }), params);

    expect(mockedRequireWithinForTier).toHaveBeenCalledWith(
      "ultra",
      FEATURES.MAX_ASSIGNMENTS_PER_COURSE,
      3,
      { isAdmin: false },
    );
    expect(mockedRequireWithin).not.toHaveBeenCalled();
  });

  it("on a free-tier owner at the cap: admin bypasses max_assignments_per_course (201 + write); owner and co-teacher get 403 FEATURE_LOCKED", async () => {
    const { FeatureError } = await import("@/lib/entitlements-core");
    mockedGetModuleContext.mockResolvedValue({ ...moduleCtx, ownerTier: "free" } as never);
    mockedRequireWithinForTier.mockImplementation(async (tier, feature, current, opts) => {
      if (tier === "free" && current >= 2 && !opts?.isAdmin) {
        throw new FeatureError(feature, "premium", { limit: 2, current });
      }
    });
    prismaMock.lesson.count.mockResolvedValue(2);
    prismaMock.lesson.create.mockResolvedValue({ id: "l2", title: "HW" });

    mockedRequirePermission.mockResolvedValue({ user: { id: "a1", role: "admin" } } as never);
    const adminRes = await POST(makeReq({ title: "HW", type: "ASSIGNMENT" }), params);
    expect(adminRes.status).toBe(201);
    expect(prismaMock.lesson.create).toHaveBeenCalledTimes(1);

    for (const user of [
      { id: "u-owner", role: "teacher" },
      { id: "u-co", role: "teacher" },
    ]) {
      mockedRequirePermission.mockResolvedValue({ user } as never);
      const res = await POST(makeReq({ title: "HW", type: "ASSIGNMENT" }), params);
      const body = await res.json();
      expect(res.status).toBe(403);
      expect(body.code).toBe("FEATURE_LOCKED");
    }
    expect(prismaMock.lesson.create).toHaveBeenCalledTimes(1);
  });

  it("returns 404 when the module context is missing", async () => {
    mockedGetModuleContext.mockResolvedValue(null);

    const res = await POST(makeReq({ title: "x" }), params);
    expect(res.status).toBe(404);
    expect(mockedRequirePermission).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(makeReq({ title: "x" }), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body).toEqual({ success: false, error: "Forbidden" });
  });

  it("returns 400 on invalid input (empty title)", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);

    const res = await POST(makeReq({ title: "" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.lesson.create).not.toHaveBeenCalled();
  });
});

describe("POST /api/modules/[id]/lessons — không lộ hash (D-410)", () => {
  it("trả hasPassword, không trả passwordHash", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.create.mockResolvedValue({ id: "l1", type: "READING", passwordHash: null });
    const res = await POST(makeReq({ title: "Intro", type: "READING" }), params);
    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body.data).not.toHaveProperty("passwordHash");
    expect(body.data.hasPassword).toBe(false);
  });

  it("bỏ qua trường khoá do client gửi lên khi TẠO (form tạo bài không có ô này)", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.create.mockResolvedValue({ id: "l1", type: "READING", passwordHash: null });
    await POST(makeReq({ title: "Intro", password: "pw" }), params);
    expect(prismaMock.lesson.create.mock.calls[0][0].data).not.toHaveProperty("password");
    expect(prismaMock.lesson.create.mock.calls[0][0].data).not.toHaveProperty("passwordHash");
  });
});

describe("POST /api/modules/[id]/lessons — section phải thuộc chính module đó (H6.1)", () => {
  it("rejects a sectionId from another module with 400 field sectionId and creates nothing", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.section.findUnique.mockResolvedValue({ moduleId: "m2" });

    const res = await POST(
      makeReq({ title: "Intro", type: "READING", sectionId: "s-foreign" }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.field).toBe("sectionId");
    expect(prismaMock.lesson.create).not.toHaveBeenCalled();
  });

  it("accepts a sectionId of the same module", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.section.findUnique.mockResolvedValue({ moduleId: "m1" });
    prismaMock.lesson.create.mockResolvedValue({ id: "l1", title: "Intro" });

    const res = await POST(makeReq({ title: "Intro", type: "READING", sectionId: "s1" }), params);

    expect(res.status).toBe(201);
    expect(prismaMock.section.findUnique).toHaveBeenCalledWith({
      where: { id: "s1" },
      select: { moduleId: true },
    });
    expect(prismaMock.lesson.create).toHaveBeenCalled();
  });

  it("records CREATE LESSON edit log with lessonId", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.lesson.create.mockResolvedValue({ id: "l1", title: "Bài 1" });

    const res = await POST(makeReq({ title: "Bài 1", type: "READING" }), params);
    expect(res.status).toBe(201);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "LESSON",
      targetId: "l1",
      targetLabel: "Bài 1",
      action: "CREATE",
      lessonId: "l1",
    });
  });
});
