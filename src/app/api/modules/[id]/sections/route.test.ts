import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-handler tests for POST /api/modules/[id]/sections.
 * Mocked seams: prisma, auth (real AuthError), course-access (getModuleContext).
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

vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));

vi.mock("@/lib/course-access", () => ({ getModuleContext: vi.fn() }));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { getModuleContext } from "@/lib/course-access";
import { requireFeatureForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetModuleContext = vi.mocked(getModuleContext);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "m1" }) };
const moduleCtx = { moduleId: "m1", courseId: "c1", ownerId: "u-owner", ownerTier: "premium" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/modules/[id]/sections", () => {
  it("creates a section and returns 201", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.section.create.mockResolvedValue({ id: "s1", title: "Week 1" });

    const res = await POST(makeReq({ title: "Week 1" }), params);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe("s1");
    expect(prismaMock.section.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ moduleId: "m1" }) }),
    );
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
    expect(prismaMock.section.create).not.toHaveBeenCalled();
  });
});

describe("POST /api/modules/[id]/sections — khoá truy cập (D-410)", () => {
  beforeEach(() => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
  });

  it("tạo nhóm có mật khẩu: gác theo tier chủ khoá, ghi hash, không trả hash", async () => {
    prismaMock.section.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({ id: "s1", ...data }),
    );
    const res = await POST(makeReq({ title: "Week 1", password: "pw" }), params);
    const body = await res.json();
    expect(res.status).toBe(201);
    expect(vi.mocked(requireFeatureForTier)).toHaveBeenCalledWith("premium", "module_access_lock", {
      isAdmin: false,
    });
    expect(typeof prismaMock.section.create.mock.calls[0][0].data.passwordHash).toBe("string");
    expect(body.data).not.toHaveProperty("passwordHash");
    expect(body.data.hasPassword).toBe(true);
  });

  it("chủ khoá free: admin tạo nhóm có khoá ⇒ 201 + ghi; owner / co-teacher ⇒ 403 FEATURE_LOCKED", async () => {
    mockedGetModuleContext.mockResolvedValue({ ...moduleCtx, ownerTier: "free" } as never);
    vi.mocked(requireFeatureForTier).mockImplementation(async (tier, _key, opts) => {
      if (tier === "free" && !opts?.isAdmin) {
        throw new FeatureError("module_access_lock", "premium");
      }
    });
    prismaMock.section.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({ id: "s1", ...data }),
    );

    mockedRequirePermission.mockResolvedValue({ user: { id: "a1", role: "admin" } } as never);
    const adminRes = await POST(makeReq({ title: "Week 1", password: "pw" }), params);
    expect(adminRes.status).toBe(201);
    expect(prismaMock.section.create).toHaveBeenCalledTimes(1);

    for (const user of [
      { id: "u-owner", role: "teacher" },
      { id: "u-co", role: "teacher" },
    ]) {
      mockedRequirePermission.mockResolvedValue({ user } as never);
      const res = await POST(makeReq({ title: "Week 1", password: "pw" }), params);
      const body = await res.json();
      expect(res.status).toBe(403);
      expect(body.code).toBe("FEATURE_LOCKED");
    }
    expect(prismaMock.section.create).toHaveBeenCalledTimes(1);
  });

  it("tạo nhóm không có trường khoá ⇒ không gác", async () => {
    prismaMock.section.create.mockResolvedValue({ id: "s1", title: "W", passwordHash: null });
    const res = await POST(makeReq({ title: "W" }), params);
    expect(res.status).toBe(201);
    expect(vi.mocked(requireFeatureForTier)).not.toHaveBeenCalled();
  });

  it("records CREATE SECTION edit log", async () => {
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.section.create.mockResolvedValue({ id: "s1", title: "Nhóm 1", passwordHash: null });

    const res = await POST(makeReq({ title: "Nhóm 1" }), params);
    expect(res.status).toBe(201);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "SECTION",
      targetId: "s1",
      targetLabel: "Nhóm 1",
      action: "CREATE",
    });
  });
});
