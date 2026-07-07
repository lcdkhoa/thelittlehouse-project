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

vi.mock("@/lib/entitlements", () => ({ requireWithin: vi.fn() }));

vi.mock("@/lib/course-access", () => ({ getModuleContext: vi.fn() }));

import { POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { requireWithin } from "@/lib/entitlements";
import { getModuleContext } from "@/lib/course-access";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedRequireWithin = vi.mocked(requireWithin);
const mockedGetModuleContext = vi.mocked(getModuleContext);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "m1" }) };
const moduleCtx = { moduleId: "m1", courseId: "c1", ownerId: "u-owner" };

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
    expect(mockedRequireWithin).toHaveBeenCalledOnce();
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
