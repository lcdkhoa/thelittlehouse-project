import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for GET /api/notifications/realtime-token — mint a short-lived Supabase
 * JWT for the caller (503 when Realtime isn't configured). Mocks auth, the token
 * minter, and the rate-limit seam.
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

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});
vi.mock("@/lib/supabase-token", () => ({ mintSupabaseToken: vi.fn() }));

import { GET } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { mintSupabaseToken } from "@/lib/supabase-token";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedMint = vi.mocked(mintSupabaseToken);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
});

describe("GET /api/notifications/realtime-token", () => {
  it("returns a minted token", async () => {
    mockedMint.mockReturnValue("jwt-token");
    const res = await GET(makeReq());
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual({ token: "jwt-token" });
    expect(mockedMint).toHaveBeenCalledWith("u1");
  });

  it("returns 503 when Realtime is not configured", async () => {
    mockedMint.mockReturnValue(null);
    const res = await GET(makeReq());
    expect(res.status).toBe(503);
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await GET(makeReq());
    expect(res.status).toBe(401);
  });
});
