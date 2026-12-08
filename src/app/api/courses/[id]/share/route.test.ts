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
  return { AuthError, requirePermission: vi.fn() };
});
vi.mock("@/lib/course-access", () => ({ getCourseOwner: vi.fn() }));
vi.mock("@/lib/share-access", () => ({ generateShareToken: () => "tok123456789012345" }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { DELETE, POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedPerm = vi.mocked(requirePermission);
const mockedOwner = vi.mocked(getCourseOwner);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

function makeReq(body?: unknown): NextRequest {
  const url = "http://localhost/api/courses/c1/share";
  return {
    headers: new Headers(),
    method: "POST",
    url,
    nextUrl: new URL(url),
    json: async () => body ?? {},
  } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  mockedPerm.mockReset();
  mockedOwner.mockReset();
  mockedRecordCourseEdit.mockReset();
  mockedPerm.mockResolvedValue({ user: { id: "u1", email: "o@x.com" } } as never);
  mockedOwner.mockResolvedValue({ courseId: "c1", ownerId: "u1", ownerTier: "free" } as never);
});

describe("POST /api/courses/[id]/share", () => {
  it("enables the link, generating a token", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ shareToken: null, slug: "s1" } as never);
    prismaMock.course.update.mockResolvedValue({
      slug: "s1",
      shareToken: "tok123456789012345",
    } as never);
    const res = await POST(makeReq(), params);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.token).toBe("tok123456789012345");
    expect(json.data.url).toContain("/courses/s1/learn?share=tok123456789012345");
    expect(prismaMock.course.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "c1" }, data: { shareToken: "tok123456789012345" } }),
    );
  });

  it("keeps the existing token when already enabled and not rotating", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ shareToken: "existing", slug: "s1" } as never);
    const res = await POST(makeReq(), params);
    const json = await res.json();
    expect(json.data.token).toBe("existing");
    expect(prismaMock.course.update).not.toHaveBeenCalled();
  });

  it("rotates to a new token when { rotate: true }", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ shareToken: "existing", slug: "s1" } as never);
    prismaMock.course.update.mockResolvedValue({
      slug: "s1",
      shareToken: "tok123456789012345",
    } as never);
    const res = await POST(makeReq({ rotate: true }), params);
    const json = await res.json();
    expect(json.data.token).toBe("tok123456789012345");
    expect(prismaMock.course.update).toHaveBeenCalled();
  });

  it("records UPDATE shareToken on POST when token is generated or rotated", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      shareToken: null,
      slug: "s1",
      title: "Khóa S",
    } as never);
    prismaMock.course.update.mockResolvedValue({
      slug: "s1",
      shareToken: "tok123456789012345",
    } as never);
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u1", impersonatedBy: undefined },
      targetType: "COURSE",
      targetId: "c1",
      targetLabel: "Khóa S",
      action: "UPDATE",
      fields: ["shareToken"],
    });
  });

  it("404s when the course does not exist", async () => {
    mockedOwner.mockResolvedValue(null as never);
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("propagates 403 from requirePermission (non-owner)", async () => {
    mockedPerm.mockRejectedValue(new AuthError(403, "forbidden"));
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
  });
});

describe("DELETE /api/courses/[id]/share", () => {
  it("disables the link (token → null)", async () => {
    prismaMock.course.update.mockResolvedValue({ shareToken: null } as never);
    const res = await DELETE(makeReq(), params);
    const json = await res.json();
    expect(json.data.disabled).toBe(true);
    expect(prismaMock.course.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { shareToken: null },
    });
  });

  it("404s when the course does not exist", async () => {
    mockedOwner.mockResolvedValue(null as never);
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("propagates 403 from requirePermission (non-owner)", async () => {
    mockedPerm.mockRejectedValue(new AuthError(403, "forbidden"));
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("records UPDATE shareToken on DELETE when token existed", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      shareToken: "existing",
      title: "Khóa S",
    } as never);
    prismaMock.course.update.mockResolvedValue({ shareToken: null } as never);
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u1", impersonatedBy: undefined },
      targetType: "COURSE",
      targetId: "c1",
      targetLabel: "Khóa S",
      action: "UPDATE",
      fields: ["shareToken"],
    });
  });

  it("does not record edit log on DELETE when token was already null", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      shareToken: null,
      title: "Khóa S",
    } as never);
    prismaMock.course.update.mockResolvedValue({ shareToken: null } as never);
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).not.toHaveBeenCalled();
  });
});

describe("POST body parsing", () => {
  it("treats an unparseable body as no-rotate (first enable still generates a token)", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ shareToken: null, slug: "s1" } as never);
    prismaMock.course.update.mockResolvedValue({
      slug: "s1",
      shareToken: "tok123456789012345",
    } as never);
    // json() throws → the route's .catch(() => ({})) yields an empty body.
    const url = "http://localhost/api/courses/c1/share";
    const badReq = {
      headers: new Headers(),
      method: "POST",
      url,
      nextUrl: new URL(url),
      json: async () => {
        throw new Error("bad json");
      },
    } as unknown as NextRequest;
    const res = await POST(badReq, params);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.token).toBe("tok123456789012345");
  });
});
