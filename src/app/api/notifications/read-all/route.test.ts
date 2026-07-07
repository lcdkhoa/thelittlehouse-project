import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for POST /api/notifications/read-all — mark all visible notifications
 * read for the caller. Mocks auth, the helper, and the rate-limit seam.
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

vi.mock("@/lib/notifications", () => ({ markAllRead: vi.fn() }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { markAllRead } from "@/lib/notifications";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedMarkAll = vi.mocked(markAllRead);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/notifications/read-all", () => {
  it("marks everything read for the caller", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    const res = await POST(makeReq());
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual({ ok: true });
    expect(mockedMarkAll).toHaveBeenCalledWith("u1");
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await POST(makeReq());
    expect(res.status).toBe(401);
    expect(mockedMarkAll).not.toHaveBeenCalled();
  });
});
