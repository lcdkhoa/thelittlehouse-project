import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * Tests for GET /api/payments/orders/by-id/[orderId]. Auth + DB mocked; the
 * buyer OR an admin may view; anyone else gets 403.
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

function params(orderId: string) {
  return { params: Promise.resolve({ orderId }) };
}

const order = {
  id: "o1",
  orderCode: "OC1",
  planKey: "premium",
  interval: "MONTH",
  amount: 100000,
  originalAmount: 100000,
  discountAmount: 0,
  provider: "VIETQR",
  status: "PAID",
  expiresAt: null,
  createdAt: new Date(0),
  userId: "u1",
  user: { name: "Buyer", email: "b@x.com" },
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/payments/orders/by-id/[orderId]", () => {
  it("returns the order detail for its owner", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.order.findUnique.mockResolvedValue(order);

    const res = await GET(makeReq(), params("o1"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.orderCode).toBe("OC1");
    expect(body.data.user).toEqual({ name: "Buyer", email: "b@x.com" });
  });

  it("lets an admin view another user's order", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "admin", role: "admin" } as never);
    prismaMock.order.findUnique.mockResolvedValue(order);

    const res = await GET(makeReq(), params("o1"));

    expect(res.status).toBe(200);
  });

  it("returns 404 for a non-owner non-admin with body byte-identical to a missing order", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u2", role: "teacher" } as never);
    prismaMock.order.findUnique.mockResolvedValue(order);
    const foreignRes = await GET(makeReq(), params("o1"));
    const foreignText = await foreignRes.text();

    prismaMock.order.findUnique.mockResolvedValue(null);
    const missingRes = await GET(makeReq(), params("missing"));
    const missingText = await missingRes.text();

    expect(foreignRes.status).toBe(404);
    expect(missingRes.status).toBe(404);
    expect(foreignText).toBe(missingText);
    expect(JSON.parse(foreignText)).toEqual({ success: false, error: "Order not found" });
  });

  it("returns 404 when the order does not exist", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.order.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params("missing"));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body).toEqual({ success: false, error: "Order not found" });
  });

  it("maps an AuthError to 401 when unauthenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await GET(makeReq(), params("o1"));
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body).toEqual({ success: false, error: "Authentication required" });
  });
});
