import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET /api/device-link/[requestId] — the poll endpoint.
 * Returns only status and device metadata — never returns a token or claims sessions (H1).
 */

const mocks = vi.hoisted(() => ({ enforceRateLimit: vi.fn() }));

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
  return { AuthError, getAuthContext: vi.fn() };
});
vi.mock("@/lib/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit");
  return { ...actual, enforceRateLimit: mocks.enforceRateLimit };
});

import { GET } from "./route";
import { getAuthContext } from "@/lib/auth";
import { RateLimitError } from "@/lib/rate-limit";

const mockedGetAuthContext = vi.mocked(getAuthContext);

function makeReq(headers?: Record<string, string>): NextRequest {
  return { headers: new Headers(headers) } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ requestId: "req-1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mocks.enforceRateLimit.mockResolvedValue(undefined);
  mockedGetAuthContext.mockResolvedValue({ user: null });
});

describe("GET /api/device-link/[requestId]", () => {
  it("returns 404 when the request is unknown for both anonymous and signed-in callers", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue(null);

    const anonRes = await GET(makeReq(), params);
    expect(anonRes.status).toBe(404);

    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    const signedRes = await GET(makeReq(), params);
    expect(signedRes.status).toBe(404);
  });

  it("returns only status (no userAgent, ipAddress, createdAt) to an anonymous caller", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "PENDING",
      expiresAt: new Date("2999-01-01"),
      userAgent: "UA",
      ipAddress: "1.2.3.4",
      createdAt: new Date(),
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ status: "PENDING" });
  });

  it("returns status, userAgent, ipAddress and createdAt to a signed-in caller", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "PENDING",
      expiresAt: new Date("2999-01-01"),
      userAgent: "UA",
      ipAddress: "1.2.3.4",
      createdAt,
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({
      status: "PENDING",
      userAgent: "UA",
      ipAddress: "1.2.3.4",
      createdAt: createdAt.toISOString(),
    });
    expect(body.data).not.toHaveProperty("token");
  });

  it("reports EXPIRED for a stale PENDING request to an anonymous caller without device metadata", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "PENDING",
      expiresAt: new Date("2000-01-01"),
      userAgent: "UA",
      ipAddress: "1.2.3.4",
      createdAt: new Date(),
    });
    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(body.data).toEqual({ status: "EXPIRED" });
  });

  it("reports EXPIRED for an APPROVED request past expiresAt", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "APPROVED",
      expiresAt: new Date("2000-01-01"),
      userAgent: null,
      ipAddress: null,
      createdAt: new Date(),
    });
    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(body.data.status).toBe("EXPIRED");
  });

  it("poll never returns a token field (even when signed in and APPROVED)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "APPROVED",
      expiresAt: new Date("2999-01-01"),
      userAgent: "UA-Phone",
      ipAddress: "1.2.3.4",
      createdAt: new Date(),
      token: "secret-token",
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.status).toBe("APPROVED");
    expect(body.data.userAgent).toBe("UA-Phone");
    expect(body.data.ipAddress).toBe("1.2.3.4");
    expect(body.data).not.toHaveProperty("token");
    expect(prismaMock.deviceLoginRequest.updateMany).not.toHaveBeenCalled();
  });

  it("returns 429 when rate-limited without calling getAuthContext or findUnique", async () => {
    mocks.enforceRateLimit.mockRejectedValue(new RateLimitError(30));

    const res = await GET(makeReq({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" }), params);

    expect(res.status).toBe(429);
    expect(mocks.enforceRateLimit).toHaveBeenCalledWith("device-link-poll:203.0.113.9", {
      name: "device-link-poll",
      limit: 120,
      windowSec: 60,
    });
    expect(mockedGetAuthContext).not.toHaveBeenCalled();
    expect(prismaMock.deviceLoginRequest.findUnique).not.toHaveBeenCalled();
  });
});
