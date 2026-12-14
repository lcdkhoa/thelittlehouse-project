import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * Tests for GET /api/payments/orders/[orderCode]/status. Auth + DB mocked; the
 * handler enforces per-row ownership (only the buyer may poll their order).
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
  return { AuthError, requireAuth: vi.fn() };
});

import { GET } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}

function params(orderCode: string) {
  return { params: Promise.resolve({ orderCode }) };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/payments/orders/[orderCode]/status", () => {
  it("returns the order status for its owner", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.order.findUnique.mockResolvedValue({
      userId: "u1",
      status: "PAID",
      planKey: "premium",
      amount: 100000,
      provider: "VIETQR",
    });

    const res = await GET(makeReq(), params("OC1"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      success: true,
      data: { status: "PAID", planKey: "premium", amount: 100000, provider: "VIETQR" },
    });
  });

  it("returns 404 when the order does not exist", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.order.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params("OC1"));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body).toEqual({ success: false, error: "Order not found" });
  });

  it("returns 404 for another student's order with body byte-identical to a missing order", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u2", role: "student" } as never);
    prismaMock.order.findUnique.mockResolvedValue({ userId: "u1", status: "PENDING" });
    const foreignRes = await GET(makeReq(), params("OC1"));
    const foreignText = await foreignRes.text();

    prismaMock.order.findUnique.mockResolvedValue(null);
    const missingRes = await GET(makeReq(), params("OC-MISSING"));
    const missingText = await missingRes.text();

    expect(foreignRes.status).toBe(404);
    expect(missingRes.status).toBe(404);
    expect(foreignText).toBe(missingText);
    expect(JSON.parse(foreignText)).toEqual({ success: false, error: "Order not found" });
  });

  it("lets an admin view another user's order status", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "admin1", role: "admin" } as never);
    prismaMock.order.findUnique.mockResolvedValue({
      userId: "u1",
      status: "PAID",
      planKey: "premium",
      amount: 100000,
      provider: "VIETQR",
    });

    const res = await GET(makeReq(), params("OC1"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      success: true,
      data: { status: "PAID", planKey: "premium", amount: 100000, provider: "VIETQR" },
    });
  });

  it("maps an AuthError to 401 when unauthenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await GET(makeReq(), params("OC1"));
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body).toEqual({ success: false, error: "Authentication required" });
  });
});
