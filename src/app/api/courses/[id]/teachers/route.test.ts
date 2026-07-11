import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";
import { FeatureError } from "@/lib/entitlements-core";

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

vi.mock("@/lib/course-access", () => ({ getCourseOwner: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ requireWithinForTier: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));
vi.mock("@/lib/subscription-core", () => ({ effectiveTier: vi.fn(() => "free") }));

import { GET, POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { requireWithinForTier } from "@/lib/entitlements";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetCourseOwner = vi.mocked(getCourseOwner);
const mockedRequireWithinForTier = vi.mocked(requireWithinForTier);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "c1" }) };
const ownerCtx = { user: { id: "u-owner", role: "teacher" } };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/courses/[id]/teachers", () => {
  it("lists co-teachers for the owner", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockResolvedValue(ownerCtx as never);
    prismaMock.courseTeacher.findMany.mockResolvedValue([{ userId: "t2", status: "ACCEPTED" }]);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: [{ userId: "t2", status: "ACCEPTED" }] });
  });

  it("returns 404 for an unknown course", async () => {
    mockedGetCourseOwner.mockResolvedValue(null);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("maps an RBAC denial to 403", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });
});

describe("POST /api/courses/[id]/teachers", () => {
  it("invites a teacher-role user and returns 201", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockResolvedValue(ownerCtx as never);
    prismaMock.user.findUnique.mockResolvedValue({ id: "t2", role: "teacher", name: "Tara" });
    prismaMock.course.findUnique.mockResolvedValue({
      title: "T",
      owner: { tier: "free", tierExpiresAt: null },
    });
    prismaMock.courseTeacher.count.mockResolvedValue(0);
    mockedRequireWithinForTier.mockResolvedValue(undefined as never);
    prismaMock.courseTeacher.upsert.mockResolvedValue({});

    const res = await POST(makeReq({ email: "t2@x.com" }), params);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body).toEqual({ success: true, data: { invited: true } });
    expect(mockedRequireWithinForTier).toHaveBeenCalledOnce();
    expect(prismaMock.courseTeacher.upsert).toHaveBeenCalledOnce();
  });

  it("returns 400 when the invitee is not a teacher-role user", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockResolvedValue(ownerCtx as never);
    prismaMock.user.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({ email: "nobody@x.com" }), params);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error).toBe("NOT_TEACHER");
  });

  it("returns 400 when inviting the owner", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockResolvedValue(ownerCtx as never);
    prismaMock.user.findUnique.mockResolvedValue({ id: "u-owner", role: "teacher", name: "O" });

    const res = await POST(makeReq({ email: "owner@x.com" }), params);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error).toBe("ALREADY_OWNER");
  });

  it("returns 400 on an invalid email (zod validation)", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockResolvedValue(ownerCtx as never);

    const res = await POST(makeReq({ email: "bad" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.courseTeacher.upsert).not.toHaveBeenCalled();
  });

  it("returns 403 FEATURE_LOCKED when the co-teacher quota is exceeded", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockResolvedValue(ownerCtx as never);
    prismaMock.user.findUnique.mockResolvedValue({ id: "t2", role: "teacher", name: "Tara" });
    prismaMock.course.findUnique.mockResolvedValue({
      title: "T",
      owner: { tier: "free", tierExpiresAt: null },
    });
    prismaMock.courseTeacher.count.mockResolvedValue(1);
    mockedRequireWithinForTier.mockRejectedValue(
      new FeatureError(
        "co_teachers_per_course",
        { key: "premium", name: "Premium" },
        {
          limit: 1,
          current: 1,
        },
      ),
    );

    const res = await POST(makeReq({ email: "t2@x.com" }), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
    expect(prismaMock.courseTeacher.upsert).not.toHaveBeenCalled();
  });

  it("maps an RBAC denial to 403", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(makeReq({ email: "t2@x.com" }), params);
    expect(res.status).toBe(403);
  });
});
