import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for /api/courses/[id]/settings (GET / PUT). DB and auth are mocked; the
 * pure course-settings helpers and zod validation run for real.
 *
 * Nothing here is plan-gated any more: the content background moved onto the
 * course itself (2026-07-28) and is written through PATCH /api/courses/[id].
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

import { GET, PUT } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/courses/[id]/settings", () => {
  it("returns normalized defaults when no row is saved", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.courseSetting.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({ fontScale: 100, contentWidth: "comfortable" });
    // The background is not a learner setting any more — never served from here.
    expect(body.data).not.toHaveProperty("bgType");
  });

  it("maps an AuthError (401) from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Unauthorized"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(401);
  });
});

describe("PUT /api/courses/[id]/settings", () => {
  it("upserts settings that need no gate and returns 200", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u1" });
    prismaMock.courseSetting.upsert.mockResolvedValue({ fontScale: 120 });

    const res = await PUT(makeReq({ fontScale: 120 }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.fontScale).toBe(120);
    expect(prismaMock.courseSetting.upsert).toHaveBeenCalledOnce();
  });

  // A learner used to be able to paint their own background through here. Since
  // 2026-07-28 the field belongs to the course, so the endpoint must silently
  // drop it (zod strips it) instead of writing a per-learner override — for the
  // learner AND for the owner, who now edits it in /teach.
  it.each([
    ["a learner", { id: "learner", role: "student" }],
    ["the course owner", { id: "owner1", role: "teacher" }],
    ["an admin", { id: "admin1", role: "admin" }],
  ])("ignores a background sent by %s", async (_who, actor) => {
    mockedRequireAuth.mockResolvedValue(actor as never);
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "owner1" });
    prismaMock.courseSetting.findUnique.mockResolvedValue(null);
    prismaMock.courseSetting.upsert.mockResolvedValue({ fontScale: 100 });

    const res = await PUT(makeReq({ bgType: "color", bgColor: "#fff", fontScale: 110 }), params);

    expect(res.status).toBe(200);
    const call = prismaMock.courseSetting.upsert.mock.calls[0][0];
    expect(call.update).toEqual({ fontScale: 110 });
    expect(call.create).not.toHaveProperty("bgType");
  });

  it("returns 404 when the course does not exist", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.course.findUnique.mockResolvedValue(null);

    const res = await PUT(makeReq({ fontScale: 120 }), params);
    expect(res.status).toBe(404);
  });

  it("returns 400 on an out-of-range fontScale (zod validation)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u1" });

    const res = await PUT(makeReq({ fontScale: 999 }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.courseSetting.upsert).not.toHaveBeenCalled();
  });
});
