import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * API-handler tests for /api/sections/[id] (PATCH / DELETE).
 * Mocked seams: prisma, auth (real AuthError), course-access (getSectionContext).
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

vi.mock("@/lib/course-access", () => ({ getSectionContext: vi.fn() }));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { DELETE, PATCH } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { getSectionContext } from "@/lib/course-access";
import { requireFeatureForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetSectionContext = vi.mocked(getSectionContext);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "s1" }) };
const sectionCtx = {
  sectionId: "s1",
  moduleId: "m1",
  courseId: "c1",
  ownerId: "u-owner",
  ownerTier: "premium",
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("PATCH /api/sections/[id]", () => {
  it("updates a section and returns 200", async () => {
    mockedGetSectionContext.mockResolvedValue(sectionCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.section.update.mockResolvedValue({ id: "s1", title: "Renamed" });

    const res = await PATCH(makeReq({ title: "Renamed" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      success: true,
      data: { id: "s1", title: "Renamed", hasPassword: false },
    });
    expect(prismaMock.section.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { title: "Renamed" },
    });
  });

  it("returns 404 when the section context is missing", async () => {
    mockedGetSectionContext.mockResolvedValue(null);

    const res = await PATCH(makeReq({ title: "x" }), params);
    expect(res.status).toBe(404);
    expect(mockedRequirePermission).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetSectionContext.mockResolvedValue(sectionCtx as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PATCH(makeReq({ title: "x" }), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body).toEqual({ success: false, error: "Forbidden" });
  });

  it("returns 400 on invalid input (empty title)", async () => {
    mockedGetSectionContext.mockResolvedValue(sectionCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);

    const res = await PATCH(makeReq({ title: "" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.section.update).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/sections/[id]", () => {
  it("deletes a section and returns its id", async () => {
    mockedGetSectionContext.mockResolvedValue(sectionCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.section.delete.mockResolvedValue({ id: "s1" });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { id: "s1" } });
    expect(prismaMock.section.delete).toHaveBeenCalledWith({ where: { id: "s1" } });
  });

  it("returns 404 when the section context is missing", async () => {
    mockedGetSectionContext.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
    expect(prismaMock.section.delete).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetSectionContext.mockResolvedValue(sectionCtx as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(403);
  });
});

describe("PATCH /api/sections/[id] — khoá truy cập (D-410)", () => {
  beforeEach(() => {
    mockedGetSectionContext.mockResolvedValue(sectionCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
  });

  it("đặt mật khẩu: gác trên tier chủ khoá, lưu hash, KHÔNG trả hash", async () => {
    prismaMock.section.update.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({ id: "s1", title: "A", ...data }),
    );
    const res = await PATCH(makeReq({ password: "pw" }), params);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(vi.mocked(requireFeatureForTier)).toHaveBeenCalledWith("premium", "module_access_lock", {
      isAdmin: false,
    });
    const written = prismaMock.section.update.mock.calls[0][0].data;
    expect(typeof written.passwordHash).toBe("string");
    expect(json.data).not.toHaveProperty("passwordHash");
    expect(json.data.hasPassword).toBe(true);
  });

  it("chủ khoá free: admin đặt khoá ⇒ 200 + ghi; owner / co-teacher ⇒ 403 FEATURE_LOCKED", async () => {
    mockedGetSectionContext.mockResolvedValue({ ...sectionCtx, ownerTier: "free" } as never);
    vi.mocked(requireFeatureForTier).mockImplementation(async (tier, _key, opts) => {
      if (tier === "free" && !opts?.isAdmin) {
        throw new FeatureError("module_access_lock", "premium");
      }
    });
    prismaMock.section.update.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({ id: "s1", title: "A", ...data }),
    );

    mockedRequirePermission.mockResolvedValue({ user: { id: "a1", role: "admin" } } as never);
    const adminRes = await PATCH(makeReq({ password: "pw" }), params);
    expect(adminRes.status).toBe(200);
    expect(prismaMock.section.update).toHaveBeenCalledTimes(1);

    for (const user of [
      { id: "u-owner", role: "teacher" },
      { id: "u-co", role: "teacher" },
    ]) {
      mockedRequirePermission.mockResolvedValue({ user } as never);
      const res = await PATCH(makeReq({ password: "pw" }), params);
      const body = await res.json();
      expect(res.status).toBe(403);
      expect(body.code).toBe("FEATURE_LOCKED");
    }
    expect(prismaMock.section.update).toHaveBeenCalledTimes(1);
  });

  it("chủ khoá không đủ gói ⇒ 403 FEATURE_LOCKED, không ghi", async () => {
    vi.mocked(requireFeatureForTier).mockRejectedValueOnce(
      new FeatureError("module_access_lock", null),
    );
    const res = await PATCH(makeReq({ password: "pw" }), params);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("FEATURE_LOCKED");
    expect(prismaMock.section.update).not.toHaveBeenCalled();
  });

  it("gỡ mật khẩu (chủ đã hạ gói) ⇒ được, không gác", async () => {
    prismaMock.section.update.mockResolvedValue({ id: "s1", title: "A", passwordHash: null });
    const res = await PATCH(makeReq({ password: null }), params);
    expect(res.status).toBe(200);
    expect(vi.mocked(requireFeatureForTier)).not.toHaveBeenCalled();
  });

  it("đổi tên không đụng khoá: không gác, data không có trường khoá", async () => {
    prismaMock.section.update.mockResolvedValue({ id: "s1", title: "B", passwordHash: "h" });
    const res = await PATCH(makeReq({ title: "B" }), params);
    expect(res.status).toBe(200);
    expect(vi.mocked(requireFeatureForTier)).not.toHaveBeenCalled();
    expect(prismaMock.section.update.mock.calls[0][0].data).toEqual({ title: "B" });
    expect((await res.json()).data).not.toHaveProperty("passwordHash");
  });

  it("cửa sổ lịch đảo ngược ⇒ 400", async () => {
    const res = await PATCH(
      makeReq({ availableFrom: "2026-10-10T00:00:00Z", availableUntil: "2026-10-01T00:00:00Z" }),
      params,
    );
    expect(res.status).toBe(400);
  });

  it("PATCH records UPDATE SECTION edit log", async () => {
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.section.findUnique.mockResolvedValue({ title: "Old" } as never);
    prismaMock.section.update.mockResolvedValue({ id: "s1", title: "New", passwordHash: null });

    const res = await PATCH(makeReq({ title: "New" }), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "SECTION",
      targetId: "s1",
      targetLabel: "New",
      action: "UPDATE",
      fields: ["title"],
    });
  });

  it("PATCH { sortOrder } records REORDER on the course", async () => {
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.course.findUnique.mockResolvedValue({ title: "Khóa 1" } as never);
    prismaMock.section.update.mockResolvedValue({ id: "s1", title: "S1", passwordHash: null });

    const res = await PATCH(makeReq({ sortOrder: 4 }), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "COURSE",
      targetId: "c1",
      targetLabel: expect.any(Function),
      action: "REORDER",
      fields: [],
    });
    const labelFn = mockedRecordCourseEdit.mock.calls[0][0].targetLabel as () => Promise<unknown>;
    await expect(labelFn()).resolves.toBe("Khóa 1");
  });
});

describe("DELETE /api/sections/[id] edit log", () => {
  it("records DELETE SECTION with title read before delete", async () => {
    mockedGetSectionContext.mockResolvedValue(sectionCtx as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.section.findUnique.mockResolvedValue({ title: "Nhóm Xoá" } as never);
    prismaMock.section.delete.mockResolvedValue({ id: "s1" });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "SECTION",
      targetId: "s1",
      targetLabel: "Nhóm Xoá",
      action: "DELETE",
    });
  });
});
