import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for POST /api/account/password — self-service password change delegated
 * to Better Auth's `changePassword`. Mocks auth + the Better Auth server API.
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

vi.mock("@/lib/auth-server", () => ({ auth: { api: { changePassword: vi.fn() } } }));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedChange = vi.mocked(auth.api.changePassword);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
});

describe("POST /api/account/password", () => {
  it("changes the password via Better Auth", async () => {
    const res = await POST(makeReq({ currentPassword: "old", newPassword: "newpass123" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(mockedChange).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({ currentPassword: "old", newPassword: "newpass123" }),
      }),
    );
  });

  it("returns 400 when the new password is too short (zod)", async () => {
    const res = await POST(makeReq({ currentPassword: "old", newPassword: "short" }));
    expect(res.status).toBe(400);
    expect(mockedChange).not.toHaveBeenCalled();
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await POST(makeReq({ currentPassword: "o", newPassword: "newpass123" }));
    expect(res.status).toBe(401);
    expect(mockedChange).not.toHaveBeenCalled();
  });
});
