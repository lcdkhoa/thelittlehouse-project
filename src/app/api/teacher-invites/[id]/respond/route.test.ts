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
  return { AuthError, requireAuth: vi.fn() };
});

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "ct1" }) };
const invitee = { id: "u-invitee", role: "teacher" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/teacher-invites/[id]/respond", () => {
  it("accepts a pending invite for the invitee", async () => {
    mockedRequireAuth.mockResolvedValue(invitee as never);
    prismaMock.courseTeacher.findUnique.mockResolvedValue({
      userId: "u-invitee",
      status: "PENDING",
    });
    prismaMock.courseTeacher.update.mockResolvedValue({});

    const res = await POST(makeReq({ action: "accept" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { status: "ACCEPTED" } });
    expect(prismaMock.courseTeacher.update).toHaveBeenCalledWith({
      where: { id: "ct1" },
      data: { status: "ACCEPTED" },
    });
  });

  it("declines a pending invite", async () => {
    mockedRequireAuth.mockResolvedValue(invitee as never);
    prismaMock.courseTeacher.findUnique.mockResolvedValue({
      userId: "u-invitee",
      status: "PENDING",
    });
    prismaMock.courseTeacher.update.mockResolvedValue({});

    const res = await POST(makeReq({ action: "decline" }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.status).toBe("DECLINED");
  });

  it("returns 404 when the invite does not exist", async () => {
    mockedRequireAuth.mockResolvedValue(invitee as never);
    prismaMock.courseTeacher.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({ action: "accept" }), params);
    expect(res.status).toBe(404);
  });

  it("returns 403 when the responder is not the invitee", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "someone-else", role: "teacher" } as never);
    prismaMock.courseTeacher.findUnique.mockResolvedValue({
      userId: "u-invitee",
      status: "PENDING",
    });

    const res = await POST(makeReq({ action: "accept" }), params);
    expect(res.status).toBe(403);
  });

  it("returns 400 when the invite was already responded to", async () => {
    mockedRequireAuth.mockResolvedValue(invitee as never);
    prismaMock.courseTeacher.findUnique.mockResolvedValue({
      userId: "u-invitee",
      status: "ACCEPTED",
    });

    const res = await POST(makeReq({ action: "accept" }), params);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error).toBe("ALREADY_RESPONDED");
  });

  it("returns 400 on an invalid action (zod validation)", async () => {
    mockedRequireAuth.mockResolvedValue(invitee as never);

    const res = await POST(makeReq({ action: "maybe" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.courseTeacher.update).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requireAuth to 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq({ action: "accept" }), params);
    expect(res.status).toBe(401);
  });
});
