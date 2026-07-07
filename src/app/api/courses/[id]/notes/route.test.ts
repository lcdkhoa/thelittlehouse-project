import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for GET /api/courses/[id]/notes — the caller's own notes/highlights
 * across a course. Auth is mocked; the query is own-scoped so no course gate.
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
  return { AuthError, requireAuth: vi.fn() };
});

import { GET } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/courses/[id]/notes", () => {
  it("returns the caller's own notes scoped to the course", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.lessonNote.findMany.mockResolvedValue([{ id: "n1" }]);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual([{ id: "n1" }]);
    expect(prismaMock.lessonNote.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { courseId: "c1", userId: "u1" } }),
    );
  });

  it("maps an AuthError (401) from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Unauthorized"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(401);
    expect(prismaMock.lessonNote.findMany).not.toHaveBeenCalled();
  });
});
