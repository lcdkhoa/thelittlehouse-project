import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET /api/device-link/[requestId] — the poll endpoint. Only the
 * creating device (matching pollSecret cookie) may claim the one-time token, and
 * the claim is single-use. Mocks prisma + next/headers cookies; matchesPollSecret
 * / pollCookieName stay real (pure).
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const cookieStore = { get: vi.fn(), set: vi.fn() };
vi.mock("next/headers", () => ({
  cookies: async () => cookieStore,
  headers: async () => new Headers(),
}));

import { GET } from "./route";

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ requestId: "req-1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/device-link/[requestId]", () => {
  it("returns 404 when the request is unknown", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue(null);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("returns status without a token while PENDING", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "PENDING",
      expiresAt: new Date("2999-01-01"),
      userAgent: "UA",
      ipAddress: "1.2.3.4",
      createdAt: new Date(),
      pollSecret: "secret",
      token: "tok",
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.status).toBe("PENDING");
    expect(body.data.token).toBeNull();
  });

  it("reports EXPIRED for a stale PENDING request", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "PENDING",
      expiresAt: new Date("2000-01-01"),
      userAgent: null,
      ipAddress: null,
      createdAt: new Date(),
      pollSecret: "secret",
      token: null,
    });
    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(body.data.status).toBe("EXPIRED");
  });

  it("withholds the token from a device without the matching cookie", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "APPROVED",
      expiresAt: new Date("2999-01-01"),
      userAgent: null,
      ipAddress: null,
      createdAt: new Date(),
      pollSecret: "secret",
      token: "tok",
    });
    cookieStore.get.mockReturnValue(undefined); // no cookie

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(body.data.token).toBeNull();
    expect(prismaMock.deviceLoginRequest.updateMany).not.toHaveBeenCalled();
  });

  it("delivers the token once to the matching device (single-use claim)", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "APPROVED",
      expiresAt: new Date("2999-01-01"),
      userAgent: null,
      ipAddress: null,
      createdAt: new Date(),
      pollSecret: "secret",
      token: "tok",
    });
    cookieStore.get.mockReturnValue({ value: "secret" });
    prismaMock.deviceLoginRequest.updateMany.mockResolvedValue({ count: 1 });

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(body.data.token).toBe("tok");
  });
});
