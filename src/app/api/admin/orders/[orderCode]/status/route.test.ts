import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * Tests for PATCH /api/admin/orders/[orderCode]/status — manual VietQR
 * activation / cancellation of a PENDING order. Mocks prisma (the $transaction
 * mock runs the callback with the mock client), auth, subscription-apply,
 * session-cache refresh, and the audit seam.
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
  return { AuthError, requireAdmin: vi.fn() };
});

vi.mock("@/lib/subscription", () => ({ applySubscriptionForOrder: vi.fn() }));
vi.mock("@/lib/session-cache", () => ({ refreshUserSessionCache: vi.fn() }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { PATCH } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { applySubscriptionForOrder } from "@/lib/subscription";
import { refreshUserSessionCache } from "@/lib/session-cache";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedApply = vi.mocked(applySubscriptionForOrder);
const mockedRefresh = vi.mocked(refreshUserSessionCache);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ orderCode: "OC1" }) };

function pendingOrder() {
  return {
    id: "o1",
    userId: "u1",
    status: "PENDING",
    rawPayload: {},
    user: { email: "buyer@x.com" },
  };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({ id: "admin1", email: "a@x.com" } as never);
});

describe("PATCH /api/admin/orders/[orderCode]/status", () => {
  it("activates a PENDING order (PAID) and grants the tier", async () => {
    prismaMock.order.findUnique.mockResolvedValue(pendingOrder());
    prismaMock.order.updateMany.mockResolvedValue({ count: 1 });

    const res = await PATCH(makeReq({ status: "PAID" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ status: "PAID" });
    expect(mockedApply.mock.calls[0][0]).toBe("o1");
    expect(mockedRefresh).toHaveBeenCalledWith("u1");
  });

  it("cancels a PENDING order without granting a tier", async () => {
    prismaMock.order.findUnique.mockResolvedValue(pendingOrder());
    prismaMock.order.updateMany.mockResolvedValue({ count: 1 });

    const res = await PATCH(makeReq({ status: "CANCELED" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ status: "CANCELED" });
    expect(mockedApply).not.toHaveBeenCalled();
  });

  it("returns 404 when the order is missing", async () => {
    prismaMock.order.findUnique.mockResolvedValue(null);
    const res = await PATCH(makeReq({ status: "PAID" }), params);
    expect(res.status).toBe(404);
  });

  it("returns 400 when the order is not pending", async () => {
    prismaMock.order.findUnique.mockResolvedValue({ ...pendingOrder(), status: "PAID" });
    const res = await PATCH(makeReq({ status: "PAID" }), params);
    expect(res.status).toBe(400);
  });

  it("returns 400 on an invalid status (zod)", async () => {
    prismaMock.order.findUnique.mockResolvedValue(pendingOrder());
    const res = await PATCH(makeReq({ status: "REFUNDED" }), params);
    expect(res.status).toBe(400);
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await PATCH(makeReq({ status: "PAID" }), params);
    expect(res.status).toBe(403);
  });
});
