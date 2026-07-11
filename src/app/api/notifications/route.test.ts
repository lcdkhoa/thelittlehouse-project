import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../test/prisma-mock";

/**
 * Tests for GET|POST /api/notifications — the caller's inbox and the admin-only
 * broadcast create. Mocks prisma, auth, the notifications inbox helper, and the
 * rate-limit / idempotency seam.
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
  return { AuthError, requireAuth: vi.fn(), requireAdmin: vi.fn() };
});

vi.mock("@/lib/notifications", () => ({ getInbox: vi.fn() }));
vi.mock("@/lib/rate-limit", () => {
  // handleApiError imports RateLimitError for its instanceof-mapping — keep a real
  // class so error paths don't crash on an undefined named import.
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn(), claimIdempotencyKey: vi.fn() };
});

import { GET, POST } from "./route";
import { AuthError, requireAdmin, requireAuth } from "@/lib/auth";
import { getInbox } from "@/lib/notifications";
import { claimIdempotencyKey } from "@/lib/rate-limit";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedGetInbox = vi.mocked(getInbox);
const mockedClaim = vi.mocked(claimIdempotencyKey);

function makeReq(body?: unknown, query = ""): NextRequest {
  return {
    headers: new Headers(),
    url: `http://x/api/notifications${query}`,
    json: async () => body,
  } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/notifications", () => {
  it("returns the caller's inbox", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    mockedGetInbox.mockResolvedValue({ items: [], unread: 0 } as never);

    const res = await GET(makeReq(undefined, "?limit=10"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { items: [], unread: 0 } });
    expect(mockedGetInbox).toHaveBeenCalledWith("u1", expect.objectContaining({ limit: 10 }));
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await GET(makeReq());
    expect(res.status).toBe(401);
  });
});

describe("POST /api/notifications", () => {
  it("creates a broadcast as admin (201)", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.notification.create.mockResolvedValue({ id: "n1", type: "SYSTEM", title: "Hi" });

    const res = await POST(makeReq({ type: "SYSTEM", title: "Hi", body: "Everyone" }));
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.id).toBe("n1");
    expect(prismaMock.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ audience: "ALL", createdBy: "admin1" }),
      }),
    );
  });

  it("returns 409 on a duplicate idempotency key", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    mockedClaim.mockResolvedValue(false); // key already used

    const res = await POST(
      makeReq({ type: "MARKETING", title: "Sale", body: "x", idempotencyKey: "key-123456" }),
    );
    expect(res.status).toBe(409);
    expect(prismaMock.notification.create).not.toHaveBeenCalled();
  });

  it("returns 400 on an invalid broadcast type (zod)", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    const res = await POST(makeReq({ type: "BOGUS", title: "x", body: "y" }));
    expect(res.status).toBe(400);
    expect(prismaMock.notification.create).not.toHaveBeenCalled();
  });

  it("maps a 403 from requireAdmin (non-admin)", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq({ type: "SYSTEM", title: "x", body: "y" }));
    expect(res.status).toBe(403);
  });
});
