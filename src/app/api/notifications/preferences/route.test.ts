import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for GET|PATCH /api/notifications/preferences — read + toggle marketing
 * consent. Mocks auth, the preference helpers, and the rate-limit seam.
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

vi.mock("@/lib/notifications", () => ({ getPreference: vi.fn(), setPreference: vi.fn() }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

import { GET, PATCH } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { getPreference, setPreference } from "@/lib/notifications";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGet = vi.mocked(getPreference);
const mockedSet = vi.mocked(setPreference);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
});

describe("GET /api/notifications/preferences", () => {
  it("returns the caller's preference", async () => {
    mockedGet.mockResolvedValue({ marketingOptIn: true } as never);
    const res = await GET(makeReq());
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual({ marketingOptIn: true });
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await GET(makeReq());
    expect(res.status).toBe(401);
  });
});

describe("PATCH /api/notifications/preferences", () => {
  it("toggles marketing opt-in", async () => {
    const res = await PATCH(makeReq({ marketingOptIn: false }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual({ marketingOptIn: false });
    expect(mockedSet).toHaveBeenCalledWith("u1", false);
  });

  it("returns 400 on a non-boolean value (zod)", async () => {
    const res = await PATCH(makeReq({ marketingOptIn: "yes" }));
    expect(res.status).toBe(400);
    expect(mockedSet).not.toHaveBeenCalled();
  });
});
