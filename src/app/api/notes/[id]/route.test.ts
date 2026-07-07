import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * API-handler tests for /api/notes/[id] (PATCH / DELETE).
 * Notes are owner-scoped: a note that isn't yours behaves as 404, never 403.
 * Mocked seams: prisma, auth (real AuthError; requireAuth).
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

import { DELETE, PATCH } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "n1" }) };
const user = { id: "u1", email: "u@x.com", role: "student" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("PATCH /api/notes/[id]", () => {
  it("updates the note body and returns 200", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    prismaMock.lessonNote.findUnique.mockResolvedValue({
      id: "n1",
      userId: "u1",
      anchor: { exact: "hi" },
    });
    prismaMock.lessonNote.update.mockResolvedValue({ id: "n1", body: "edited" });

    const res = await PATCH(makeReq({ body: "edited" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { id: "n1", body: "edited" } });
    expect(prismaMock.lessonNote.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "n1" }, data: { body: "edited" } }),
    );
  });

  it("returns 404 for a note owned by someone else (no existence leak)", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    prismaMock.lessonNote.findUnique.mockResolvedValue({ id: "n1", userId: "other", anchor: null });

    const res = await PATCH(makeReq({ body: "edited" }), params);
    expect(res.status).toBe(404);
    expect(prismaMock.lessonNote.update).not.toHaveBeenCalled();
  });

  it("returns 404 when the note does not exist", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    prismaMock.lessonNote.findUnique.mockResolvedValue(null);

    const res = await PATCH(makeReq({ body: "edited" }), params);
    expect(res.status).toBe(404);
  });

  it("returns 400 when setting a color on a note without a highlight", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    prismaMock.lessonNote.findUnique.mockResolvedValue({ id: "n1", userId: "u1", anchor: null });

    const res = await PATCH(makeReq({ color: "yellow" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("color requires a highlight");
    expect(prismaMock.lessonNote.update).not.toHaveBeenCalled();
  });

  it("returns 400 when the patch is empty (zod refine)", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    prismaMock.lessonNote.findUnique.mockResolvedValue({
      id: "n1",
      userId: "u1",
      anchor: { exact: "hi" },
    });

    const res = await PATCH(makeReq({}), params);
    expect(res.status).toBe(400);
    expect(prismaMock.lessonNote.update).not.toHaveBeenCalled();
  });

  it("returns 401 when unauthenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await PATCH(makeReq({ body: "x" }), params);
    expect(res.status).toBe(401);
  });
});

describe("DELETE /api/notes/[id]", () => {
  it("deletes an owned note and returns deleted:true", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    prismaMock.lessonNote.findUnique.mockResolvedValue({ id: "n1", userId: "u1", anchor: null });
    prismaMock.lessonNote.delete.mockResolvedValue({ id: "n1" });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { deleted: true } });
    expect(prismaMock.lessonNote.delete).toHaveBeenCalledWith({ where: { id: "n1" } });
  });

  it("returns 404 for a note owned by someone else", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    prismaMock.lessonNote.findUnique.mockResolvedValue({ id: "n1", userId: "other", anchor: null });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
    expect(prismaMock.lessonNote.delete).not.toHaveBeenCalled();
  });
});
