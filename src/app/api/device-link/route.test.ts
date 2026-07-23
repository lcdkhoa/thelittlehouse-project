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
vi.mock("next/headers", () => ({
  cookies: async () => cookieStore,
  headers: async () => new Headers(),
}));

import { POST } from "./route";

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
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

  it("maps a DB failure through handleApiError (500)", async () => {
    prismaMock.deviceLoginRequest.create.mockRejectedValue(new Error("db down"));
    const res = await POST(makeReq());
    expect(res.status).toBe(500);
  });
});
