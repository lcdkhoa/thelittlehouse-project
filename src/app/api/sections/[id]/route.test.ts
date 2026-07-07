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

vi.mock("@/lib/course-access", () => ({ getSectionContext: vi.fn() }));

import { DELETE, PATCH } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { getSectionContext } from "@/lib/course-access";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetSectionContext = vi.mocked(getSectionContext);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "s1" }) };
const sectionCtx = { sectionId: "s1", moduleId: "m1", courseId: "c1", ownerId: "u-owner" };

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
    expect(body).toEqual({ success: true, data: { id: "s1", title: "Renamed" } });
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
