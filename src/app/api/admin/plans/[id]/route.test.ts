import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for PATCH|DELETE /api/admin/plans/[id] — update (with PlanPrice upsert /
 * deactivate) + delete. Mocks prisma, auth, entitlement-cache invalidation, audit.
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

vi.mock("@/lib/entitlements", () => ({ invalidateEntitlements: vi.fn() }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { DELETE, PATCH } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { invalidateEntitlements } from "@/lib/entitlements";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedInvalidate = vi.mocked(invalidateEntitlements);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "p1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
});

describe("PATCH /api/admin/plans/[id]", () => {
  it("updates the plan and upserts the monthly price", async () => {
    prismaMock.plan.update.mockResolvedValue({ id: "p1", key: "premium" });
    prismaMock.planPrice.upsert.mockResolvedValue({});

    const res = await PATCH(
      makeReq({ name: "Premium+", prices: { MONTH: { amount: 120000 } } }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.key).toBe("premium");
    expect(prismaMock.planPrice.upsert).toHaveBeenCalledOnce();
    expect(mockedInvalidate).toHaveBeenCalledOnce();
  });

  it("upserts the quarterly and yearly prices with their saving badge (D-284)", async () => {
    prismaMock.plan.update.mockResolvedValue({ id: "p1", key: "premium" });
    prismaMock.planPrice.upsert.mockResolvedValue({});

    const res = await PATCH(
      makeReq({
        prices: {
          QUARTER: { amount: 483000, savingPct: null, showSaving: true },
          YEAR: { amount: 1718000, savingPct: 25, showSaving: true },
        },
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.planPrice.upsert).toHaveBeenCalledTimes(2);
    expect(prismaMock.planPrice.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { planId_interval: { planId: "p1", interval: "YEAR" } },
        update: { amount: 1718000, isActive: true, savingPct: 25, showSaving: true },
      }),
    );
  });

  it("stops selling a term when its amount is null", async () => {
    prismaMock.plan.update.mockResolvedValue({ id: "p1", key: "free" });
    prismaMock.planPrice.updateMany.mockResolvedValue({ count: 1 });

    const res = await PATCH(makeReq({ prices: { MONTH: { amount: null } } }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.planPrice.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isActive: false } }),
    );
    expect(prismaMock.planPrice.upsert).not.toHaveBeenCalled();
  });

  it("leaves a term untouched when the payload omits it", async () => {
    prismaMock.plan.update.mockResolvedValue({ id: "p1", key: "premium" });
    prismaMock.planPrice.upsert.mockResolvedValue({});

    await PATCH(makeReq({ prices: { QUARTER: { amount: 483000 } } }), params);

    expect(prismaMock.planPrice.upsert).toHaveBeenCalledOnce();
    expect(prismaMock.planPrice.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { planId_interval: { planId: "p1", interval: "QUARTER" } },
      }),
    );
    expect(prismaMock.planPrice.updateMany).not.toHaveBeenCalled();
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await PATCH(makeReq({ name: "x" }), params);
    expect(res.status).toBe(403);
  });
});

describe("DELETE /api/admin/plans/[id]", () => {
  it("deletes the plan and invalidates entitlements", async () => {
    prismaMock.plan.delete.mockResolvedValue({ id: "p1", key: "gold" });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "p1" });
    expect(mockedInvalidate).toHaveBeenCalledOnce();
  });
});
