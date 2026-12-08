import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../test/prisma-mock";

/**
 * Sample API-route test with a mocked data + auth layer (no real DB — see the
 * "Mock DB" decision in docs/testing-strategy.md). We mock the three side-effect
 * modules the handler touches and drive the handler directly with a fake
 * NextRequest, asserting on the JSON envelope and HTTP status.
 *
 * `@/lib/auth` is fully mocked but re-exports a real `AuthError` class so the
 * `handleApiError` instanceof-mapping still works end to end.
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
  return {
    AuthError,
    getAuthContext: vi.fn(),
    requirePermission: vi.fn(),
  };
});

vi.mock("@/lib/entitlements", () => ({ requireWithin: vi.fn() }));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

// Imported AFTER the mocks are declared (vi.mock is hoisted regardless).
import { GET, POST } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { requireWithin } from "@/lib/entitlements";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedRequireWithin = vi.mocked(requireWithin);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

/** Build a minimal fake NextRequest carrying an optional JSON body. */
function makeReq(body?: unknown): NextRequest {
  return {
    headers: new Headers(),
    json: async () => body,
  } as unknown as NextRequest;
}

const teacherCtx = { user: { id: "u-teacher", role: "teacher" } };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  // Every course creation now also creates its OPEN class in the same
  // transaction, so the handler reads `openClass.id`. Without a default here the
  // mock returns undefined and every POST test dies on a property read rather
  // than on the thing it is actually asserting.
  prismaMock.class.create.mockResolvedValue({ id: "cls-open" });
});

describe("GET /api/courses", () => {
  it("returns the visible course list for an anonymous viewer", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    prismaMock.course.findMany.mockResolvedValue([{ id: "c1", slug: "intro" }]);

    const res = await GET(makeReq());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: [{ id: "c1", slug: "intro" }] });
    expect(prismaMock.course.findMany).toHaveBeenCalledOnce();
  });

  it("maps an error from getAuthContext through handleApiError", async () => {
    mockedGetAuthContext.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await GET(makeReq());
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body).toEqual({ success: false, error: "Authentication required" });
  });
});

describe("POST /api/courses", () => {
  it("creates a public course and returns 201", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.course.create.mockResolvedValue({ id: "c9", slug: "new-course" });

    const res = await POST(
      makeReq({
        slug: "new-course",
        title: "New Course",
        excerpt: "An excerpt",
        visibility: "PUBLIC",
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe("c9");
    // ownerId is stamped from the authenticated user
    expect(prismaMock.course.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ ownerId: "u-teacher" }) }),
    );
    // Public course → no private-quota gate
    expect(mockedRequireWithin).not.toHaveBeenCalled();
  });

  it("tạo khóa kèm một lớp OPEN và trỏ openClassId sang nó", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.course.create.mockResolvedValue({ id: "c-new", title: "Khóa mới" });
    prismaMock.class.create.mockResolvedValue({ id: "cls-open" });

    const res = await POST(makeReq({ title: "Khóa mới", excerpt: "x", slug: "khoa-moi" }));

    expect(res.status).toBe(201);
    expect(prismaMock.class.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ courseId: "c-new", kind: "OPEN" }),
      }),
    );
    expect(prismaMock.course.update).toHaveBeenCalledWith({
      where: { id: "c-new" },
      data: { openClassId: "cls-open" },
    });
  });

  it("không tạo khóa nào nếu lớp OPEN tạo hỏng (cùng một transaction)", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.course.create.mockResolvedValue({ id: "c-new", title: "Khóa mới" });
    prismaMock.class.create.mockRejectedValue(new Error("db down"));

    const res = await POST(makeReq({ title: "Khóa mới", excerpt: "x", slug: "khoa-moi" }));

    // Lỗi đi qua handleApiError → 500, và openClassId không bao giờ được set.
    expect(res.status).toBe(500);
    expect(prismaMock.course.update).not.toHaveBeenCalled();
  });

  it("gates a PRIVATE course through the max_private_courses quota", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.course.count.mockResolvedValue(0);
    prismaMock.course.create.mockResolvedValue({ id: "c10", slug: "secret" });

    await POST(
      makeReq({ slug: "secret", title: "Secret", excerpt: "hidden", visibility: "PRIVATE" }),
    );

    expect(prismaMock.course.count).toHaveBeenCalledWith({
      where: { ownerId: "u-teacher", visibility: "PRIVATE" },
    });
    expect(mockedRequireWithin).toHaveBeenCalledOnce();
  });

  it("returns 404 when the target series does not exist", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.courseSeries.findUnique.mockResolvedValue(null);

    const res = await POST(
      makeReq({
        slug: "in-series",
        title: "T",
        excerpt: "e",
        visibility: "PUBLIC",
        seriesId: "s-missing",
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body).toEqual({ success: false, error: "Series not found" });
    expect(prismaMock.course.create).not.toHaveBeenCalled();
  });

  it("refuses to attach a course to another teacher's series (403)", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.courseSeries.findUnique.mockResolvedValue({ ownerId: "u-other-teacher" });

    const res = await POST(
      makeReq({
        slug: "in-series",
        title: "T",
        excerpt: "e",
        visibility: "PUBLIC",
        seriesId: "s1",
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body).toEqual({ success: false, error: "You can only assign your own series" });
    expect(prismaMock.course.create).not.toHaveBeenCalled();
  });

  it("allows attaching to a series the teacher owns", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.courseSeries.findUnique.mockResolvedValue({ ownerId: "u-teacher" });
    prismaMock.course.create.mockResolvedValue({ id: "c11", slug: "in-series" });

    const res = await POST(
      makeReq({
        slug: "in-series",
        title: "T",
        excerpt: "e",
        visibility: "PUBLIC",
        seriesId: "s1",
      }),
    );

    expect(res.status).toBe(201);
    expect(prismaMock.course.create).toHaveBeenCalledOnce();
  });

  it("lets an admin attach a course to a series they don't own", async () => {
    const adminCtx = { user: { id: "u-admin", role: "admin" } };
    mockedRequirePermission.mockResolvedValue(adminCtx as never);
    prismaMock.courseSeries.findUnique.mockResolvedValue({ ownerId: "u-other-teacher" });
    prismaMock.course.create.mockResolvedValue({ id: "c12", slug: "admin-series" });

    const res = await POST(
      makeReq({
        slug: "admin-series",
        title: "T",
        excerpt: "e",
        visibility: "PUBLIC",
        seriesId: "s1",
      }),
    );

    expect(res.status).toBe(201);
    expect(prismaMock.course.create).toHaveBeenCalledOnce();
  });

  it("returns 400 on an invalid slug (zod validation)", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);

    const res = await POST(makeReq({ slug: "Not A Slug", title: "X", excerpt: "y" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(prismaMock.course.create).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requirePermission to its HTTP status", async () => {
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(makeReq({ slug: "x", title: "X", excerpt: "y" }));
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body).toEqual({ success: false, error: "Forbidden" });
  });

  it("teacher POST cannot set sortOrder (dropped before create)", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.course.create.mockResolvedValue({ id: "c-order", slug: "ordered" });

    const res = await POST(
      makeReq({
        slug: "ordered",
        title: "Ordered",
        excerpt: "e",
        visibility: "PUBLIC",
        sortOrder: -2147483648,
      }),
    );

    expect(res.status).toBe(201);
    const createData = prismaMock.course.create.mock.calls[0][0].data;
    expect(createData).not.toHaveProperty("sortOrder");
  });

  it("admin POST keeps sortOrder", async () => {
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-admin", role: "admin" },
    } as never);
    prismaMock.course.create.mockResolvedValue({ id: "c-admin-order", slug: "admin-order" });

    const res = await POST(
      makeReq({
        slug: "admin-order",
        title: "Admin Ordered",
        excerpt: "e",
        visibility: "PUBLIC",
        sortOrder: 5,
      }),
    );

    expect(res.status).toBe(201);
    const createData = prismaMock.course.create.mock.calls[0][0].data;
    expect(createData).toHaveProperty("sortOrder", 5);
  });

  it("records CREATE edit log with course id and title", async () => {
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-teacher", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.course.create.mockResolvedValue({
      id: "c-log",
      title: "Khóa Mới",
      slug: "khoa-moi",
    });

    const res = await POST(makeReq({ slug: "khoa-moi", title: "Khóa Mới", excerpt: "e" }));
    expect(res.status).toBe(201);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c-log",
      actor: { id: "u-teacher", impersonatedBy: null },
      targetType: "COURSE",
      targetId: "c-log",
      targetLabel: "Khóa Mới",
      action: "CREATE",
    });
  });
});
