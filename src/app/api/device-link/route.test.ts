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
    expect(cookieStore.set).toHaveBeenCalledWith(
      expect.stringMatching(/^dl_poll_/),
      expect.any(String),
      expect.objectContaining({ path: "/api/auth/device-link" }),
    );
  });

  it("enforces rate limit and purges expired requests", async () => {
    prismaMock.deviceLoginRequest.create.mockResolvedValue({});
    prismaMock.deviceLoginRequest.deleteMany.mockResolvedValue({ count: 3 });

    const res = await POST(makeReq({ "x-forwarded-for": "203.0.113.195, 10.0.0.1" }));

    expect(res.status).toBe(201);
    // The proxy appends the real client IP last; the first entry is client-typed (D-455 F4).
    expect(mockEnforceRateLimit).toHaveBeenCalledWith("10.0.0.1", {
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

describe("POST /api/device-link — caller IP (D-455 F4)", () => {
  it("keys the rate limit on the last x-forwarded-for entry, not a client-typed first one", async () => {
    prismaMock.deviceLoginRequest.create.mockResolvedValue({});

    await POST(makeReq({ "x-forwarded-for": "6.6.6.6, 1.2.3.4" }));

    expect(mockEnforceRateLimit).toHaveBeenCalledWith("1.2.3.4", expect.anything());
  });

  it("prefers cf-connecting-ip for both the rate-limit key and the stored address", async () => {
    prismaMock.deviceLoginRequest.create.mockResolvedValue({});

    await POST(makeReq({ "cf-connecting-ip": "9.9.9.9", "x-forwarded-for": "6.6.6.6, 1.2.3.4" }));

    expect(mockEnforceRateLimit).toHaveBeenCalledWith("9.9.9.9", expect.anything());
    expect(prismaMock.deviceLoginRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ ipAddress: "9.9.9.9" }) }),
    );
  });

  it("stores ipAddress null and rate-limits under 'anonymous' when no IP header exists", async () => {
    prismaMock.deviceLoginRequest.create.mockResolvedValue({});

    await POST(makeReq());

    expect(mockEnforceRateLimit).toHaveBeenCalledWith("anonymous", expect.anything());
    expect(prismaMock.deviceLoginRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ ipAddress: null }) }),
    );
  });
});
