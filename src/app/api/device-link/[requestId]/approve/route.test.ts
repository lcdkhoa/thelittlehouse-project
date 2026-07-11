import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for POST /api/device-link/[requestId]/approve — the authenticated phone
 * device attaches its one-time token to a PENDING request. Mocks prisma + auth.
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
});

describe("POST /api/device-link/[requestId]/approve", () => {
  it("approves a pending request with the token", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "PENDING",
      expiresAt: new Date("2999-01-01"),
    });
    prismaMock.deviceLoginRequest.update.mockResolvedValue({});

    const res = await POST(makeReq({ token: "one-time-tok" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ ok: true });
    expect(prismaMock.deviceLoginRequest.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "APPROVED", approvedById: "u-phone" }),
      }),
    );
  });

  it("returns 404 when the request is unknown", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq({ token: "t" }), params);
    expect(res.status).toBe(404);
  });

  it("returns 400 when the request is already handled (not PENDING)", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "APPROVED",
      expiresAt: new Date("2999-01-01"),
    });
    const res = await POST(makeReq({ token: "t" }), params);
    expect(res.status).toBe(400);
  });

  it("returns 400 when the request has expired", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "PENDING",
      expiresAt: new Date("2000-01-01"),
    });
    const res = await POST(makeReq({ token: "t" }), params);
    expect(res.status).toBe(400);
  });

  it("returns 400 when the token is missing (zod)", async () => {
    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(400);
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await POST(makeReq({ token: "t" }), params);
    expect(res.status).toBe(401);
  });
});
