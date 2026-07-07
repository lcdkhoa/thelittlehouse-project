import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for PATCH /api/notifications/[id] — mark read / dismiss for the caller.
 * Mocks auth, the notifications helpers, and the rate-limit seam.
 */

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

vi.mock("@/lib/notifications", () => ({ markRead: vi.fn(), dismiss: vi.fn() }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

import { PATCH } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { dismiss, markRead } from "@/lib/notifications";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedMarkRead = vi.mocked(markRead);
const mockedDismiss = vi.mocked(dismiss);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "n1" }) };

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
});

describe("PATCH /api/notifications/[id]", () => {
  it("marks a notification read", async () => {
    const res = await PATCH(makeReq({ action: "read" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "n1", action: "read" });
    expect(mockedMarkRead).toHaveBeenCalledWith("u1", "n1");
    expect(mockedDismiss).not.toHaveBeenCalled();
  });

  it("dismisses a notification", async () => {
    const res = await PATCH(makeReq({ action: "dismiss" }), params);
    expect(res.status).toBe(200);
    expect(mockedDismiss).toHaveBeenCalledWith("u1", "n1");
    expect(mockedMarkRead).not.toHaveBeenCalled();
  });

  it("returns 400 on an invalid action (zod)", async () => {
    const res = await PATCH(makeReq({ action: "archive" }), params);
    expect(res.status).toBe(400);
    expect(mockedMarkRead).not.toHaveBeenCalled();
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await PATCH(makeReq({ action: "read" }), params);
    expect(res.status).toBe(401);
  });
});
