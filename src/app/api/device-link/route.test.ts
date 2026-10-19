import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../test/prisma-mock";

/**
 * Tests for POST /api/device-link — create a pending QR-login request
 * (unauthenticated). Mocks prisma + next/headers cookies; pollCookieName stays
 * real (pure).
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const cookieStore = { set: vi.fn(), get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));

const { mockEnforceRateLimit } = vi.hoisted(() => ({ mockEnforceRateLimit: vi.fn() }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {
    constructor(message = "Too many requests") {
      super(message);
      this.name = "RateLimitError";
    }
  }
  return {
    RateLimitError,
    enforceRateLimit: mockEnforceRateLimit,
  };
});

import { RateLimitError } from "@/lib/rate-limit";
import { POST } from "./route";

function makeReq(headersRecord: Record<string, string> = {}): NextRequest {
  const headers = new Headers(headersRecord);
  return { headers } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockEnforceRateLimit.mockResolvedValue(undefined);
  prismaMock.deviceLoginRequest.deleteMany.mockResolvedValue({ count: 0 });
});

describe("POST /api/device-link", () => {
  it("creates a pending request and sets the poll cookie", async () => {
    prismaMock.deviceLoginRequest.create.mockResolvedValue({});

    const res = await POST(makeReq());
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.requestId).toEqual(expect.any(String));
    expect(body.data.requestId.length).toBeGreaterThan(10);
    expect(prismaMock.deviceLoginRequest.create).toHaveBeenCalledOnce();
    expect(cookieStore.set).toHaveBeenCalledOnce();
  });

  it("enforces rate limit and purges expired requests", async () => {
    prismaMock.deviceLoginRequest.create.mockResolvedValue({});
    prismaMock.deviceLoginRequest.deleteMany.mockResolvedValue({ count: 3 });

    const res = await POST(makeReq({ "x-forwarded-for": "203.0.113.195, 10.0.0.1" }));

    expect(res.status).toBe(201);
    expect(mockEnforceRateLimit).toHaveBeenCalledWith("203.0.113.195", {
      name: "device-link",
      limit: 20,
      windowSec: 60,
    });
    expect(prismaMock.deviceLoginRequest.deleteMany).toHaveBeenCalledWith({
      where: { expiresAt: { lt: expect.any(Date) } },
    });
  });

  it("returns 429 when rate limit is exceeded", async () => {
    mockEnforceRateLimit.mockRejectedValue(new RateLimitError());

    const res = await POST(makeReq());
    expect(res.status).toBe(429);
    expect(prismaMock.deviceLoginRequest.create).not.toHaveBeenCalled();
  });

  it("maps a DB failure through handleApiError (500)", async () => {
    prismaMock.deviceLoginRequest.create.mockRejectedValue(new Error("db down"));
    const res = await POST(makeReq());
    expect(res.status).toBe(500);
  });
});
