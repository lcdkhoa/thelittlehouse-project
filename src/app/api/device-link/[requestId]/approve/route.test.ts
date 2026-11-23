import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for POST /api/device-link/[requestId]/approve — the authenticated phone
 * device marks a PENDING request as APPROVED. Mocks prisma + auth.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
}));
vi.mock("@/lib/auth-server", () => ({
  auth: {
    api: {
      getSession: mockGetSession,
    },
  },
}));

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
const params = { params: Promise.resolve({ requestId: "req-1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u-phone" } as never);
  mockGetSession.mockResolvedValue({
    session: { impersonatedBy: null },
    user: { id: "u-phone" },
  });
});

describe("POST /api/device-link/[requestId]/approve", () => {
  it("rejects approval from an impersonated session with 403 and never updates request", async () => {
    mockGetSession.mockResolvedValue({
      session: { impersonatedBy: "admin-1" },
      user: { id: "u-phone" },
    });

    const res = await POST(makeReq({}), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error).toBe("DEVICE_LINK_IMPERSONATION_FORBIDDEN");
    expect(prismaMock.deviceLoginRequest.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.deviceLoginRequest.updateMany).not.toHaveBeenCalled();
  });
  it("a token in the body is ignored and never stored", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "PENDING",
      expiresAt: new Date("2999-01-01"),
    });
    prismaMock.deviceLoginRequest.updateMany.mockResolvedValue({ count: 1 });

    const res = await POST(makeReq({ token: "attacker-token-123" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ ok: true });
    expect(prismaMock.deviceLoginRequest.updateMany).toHaveBeenCalledWith({
      where: {
        requestId: "req-1",
        status: "PENDING",
        expiresAt: { gt: expect.any(Date) },
      },
      data: {
        status: "APPROVED",
        approvedById: "u-phone",
      },
    });
    const updateData = prismaMock.deviceLoginRequest.updateMany.mock.calls[0][0].data;
    expect(updateData).not.toHaveProperty("token");
  });

  it("two concurrent approvals: the second gets 400", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "PENDING",
      expiresAt: new Date("2999-01-01"),
    });
    prismaMock.deviceLoginRequest.updateMany.mockResolvedValue({ count: 0 });

    const res = await POST(makeReq({}), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("DEVICE_LINK_ALREADY_HANDLED");
  });

  it("expired request ⇒ 400", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "PENDING",
      expiresAt: new Date("2000-01-01"),
    });
    const res = await POST(makeReq({}), params);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error).toBe("DEVICE_LINK_EXPIRED");
  });

  it("a request that is no longer PENDING ⇒ 400 DEVICE_LINK_ALREADY_HANDLED", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "APPROVED",
      expiresAt: new Date("2999-01-01"),
    });
    const res = await POST(makeReq({}), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("DEVICE_LINK_ALREADY_HANDLED");
    expect(prismaMock.deviceLoginRequest.updateMany).not.toHaveBeenCalled();
  });

  it("returns 404 when the request is unknown", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(404);
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(401);
  });
});
