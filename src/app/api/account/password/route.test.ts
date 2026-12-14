import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for POST /api/account/password — self-service password change delegated
 * to Better Auth's `changePassword`. Mocks auth + the Better Auth server API.
 */

const mocks = vi.hoisted(() => ({ enforceRateLimit: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/session-cache", () => ({ refreshUserSessionCache: vi.fn() }));

vi.mock("@/lib/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit");
  return { ...actual, enforceRateLimit: mocks.enforceRateLimit };
});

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

import { APIError } from "better-auth/api";
import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { RateLimitError } from "@/lib/rate-limit";
import { refreshUserSessionCache } from "@/lib/session-cache";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedChange = vi.mocked(auth.api.changePassword);
const mockedRefreshCache = vi.mocked(refreshUserSessionCache);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mocks.enforceRateLimit.mockResolvedValue(undefined);
  mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
  prismaMock.user.updateMany.mockResolvedValue({ count: 0 });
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
    expect(mockedChange).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({ revokeOtherSessions: true }),
      }),
    );
  });

  it("returns 400 when the new password is too short (zod)", async () => {
    const res = await POST(makeReq({ currentPassword: "old", newPassword: "short" }));
    expect(res.status).toBe(400);
    expect(mockedChange).not.toHaveBeenCalled();
  });

  it("returns 400 with field errors when currentPassword or newPassword exceeds 128 chars", async () => {
    const tooLong = "a".repeat(129);
    const resNew = await POST(makeReq({ currentPassword: "old", newPassword: tooLong }));
    const bodyNew = await resNew.json();
    expect(resNew.status).toBe(400);
    expect(bodyNew.fields?.newPassword).toBe("errors.field.passwordMax");
    expect(mockedChange).not.toHaveBeenCalled();

    const resCur = await POST(makeReq({ currentPassword: tooLong, newPassword: "newpass123" }));
    const bodyCur = await resCur.json();
    expect(resCur.status).toBe(400);
    expect(bodyCur.fields?.currentPassword).toBe("errors.field.passwordMax");
    expect(mockedChange).not.toHaveBeenCalled();
  });

  it("maps a 401 from requireAuth without calling the rate limiter", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await POST(makeReq({ currentPassword: "o", newPassword: "newpass123" }));
    expect(res.status).toBe(401);
    expect(mocks.enforceRateLimit).not.toHaveBeenCalled();
    expect(mockedChange).not.toHaveBeenCalled();
  });

  it("returns 429 when rate-limited and skips Better Auth", async () => {
    mocks.enforceRateLimit.mockRejectedValue(new RateLimitError(42));
    const res = await POST(makeReq({ currentPassword: "old", newPassword: "newpass123" }));
    expect(res.status).toBe(429);
    expect(mocks.enforceRateLimit).toHaveBeenCalledWith("u1", {
      name: "account-password",
      limit: 10,
      windowSec: 900,
    });
    expect(mockedChange).not.toHaveBeenCalled();
    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
  });

  it("rejects newPassword === currentPassword with 400 PASSWORD_UNCHANGED on newPassword without calling changePassword", async () => {
    const res = await POST(makeReq({ currentPassword: "samepass123", newPassword: "samepass123" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("PASSWORD_UNCHANGED");
    expect(body.field).toBe("newPassword");
    expect(mockedChange).not.toHaveBeenCalled();
    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
  });

  it("clears mustChangePassword + tempPasswordExpiresAt and refreshes session cache when user had temp password flag", async () => {
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });
    const res = await POST(makeReq({ currentPassword: "temp1234", newPassword: "newpass123" }));

    expect(res.status).toBe(200);
    expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
      where: { id: "u1", mustChangePassword: true },
      data: { mustChangePassword: false, tempPasswordExpiresAt: null },
    });
    expect(mockedRefreshCache).toHaveBeenCalledWith("u1");
  });

  it("does not clear temp password flags or refresh cache when current password is wrong", async () => {
    mockedChange.mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Invalid password", code: "INVALID_PASSWORD" }),
    );
    const res = await POST(makeReq({ currentPassword: "wrong", newPassword: "newpass123" }));

    expect(res.status).toBe(400);
    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
    expect(mockedRefreshCache).not.toHaveBeenCalled();
  });
});

/**
 * Better Auth throws `APIError.from(status, BASE_ERROR_CODES.X)`, whose body is
 * `{ message, code }` (`@better-auth/core/dist/utils/error-codes.mjs`). The
 * generic `handleApiError` branch forwards only `body.message` — English prose
 * such as "Invalid password", which then reaches a Vietnamese user verbatim and
 * belongs to no field. Each password-specific code is re-thrown as a
 * `DomainError` so the client gets a machine token plus a tier-1 target.
 */
describe("POST /api/account/password — Better Auth error codes", () => {
  it("routes a wrong current password onto the currentPassword field", async () => {
    mockedChange.mockRejectedValue(
      new APIError("BAD_REQUEST", { message: "Invalid password", code: "INVALID_PASSWORD" }),
    );
    const res = await POST(makeReq({ currentPassword: "wrong", newPassword: "newpass123" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("INVALID_PASSWORD");
    expect(body.field).toBe("currentPassword");
  });

  it("routes a too-short/too-long password onto the newPassword field", async () => {
    for (const code of ["PASSWORD_TOO_SHORT", "PASSWORD_TOO_LONG"]) {
      mockedChange.mockRejectedValue(new APIError("BAD_REQUEST", { message: "nope", code }));
      const res = await POST(makeReq({ currentPassword: "old", newPassword: "newpass123" }));
      const body = await res.json();

      expect(res.status).toBe(400);
      expect(body.error).toBe(code);
      expect(body.field).toBe("newPassword");
    }
  });

  it("keeps an account-level code at tier 2 — no field to blame", async () => {
    mockedChange.mockRejectedValue(
      new APIError("BAD_REQUEST", {
        message: "Credential account not found",
        code: "CREDENTIAL_ACCOUNT_NOT_FOUND",
      }),
    );
    const res = await POST(makeReq({ currentPassword: "old", newPassword: "newpass123" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("CREDENTIAL_ACCOUNT_NOT_FOUND");
    expect(body.field).toBeUndefined();
  });

  // An unmapped code has no `errors.domain.*` entry, so swapping the prose for it
  // would lose information. Those keep the pre-existing pass-through behaviour.
  it("passes an unmapped Better Auth error through as prose", async () => {
    mockedChange.mockRejectedValue(
      new APIError("FORBIDDEN", { message: "Session is not fresh", code: "SESSION_NOT_FRESH" }),
    );
    const res = await POST(makeReq({ currentPassword: "old", newPassword: "newpass123" }));
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error).toBe("Session is not fresh");
  });
});
