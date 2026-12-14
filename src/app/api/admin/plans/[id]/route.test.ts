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
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedAudit = vi.mocked(logAdminAction);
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

  it("refuses with 409 errors.plan.keyImmutable when key changes and writes nothing", async () => {
    prismaMock.plan.findUnique.mockResolvedValue({ id: "p1", key: "premium" });

    const res = await PATCH(makeReq({ key: "premium_v2" }), params);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body).toEqual({ success: false, error: "errors.plan.keyImmutable" });
    expect(prismaMock.plan.update).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
    expect(mockedInvalidate).not.toHaveBeenCalled();
  });

  it("allows PATCH with the same key and isActive: false", async () => {
    prismaMock.plan.findUnique.mockResolvedValue({ id: "p1", key: "premium" });
    prismaMock.plan.update.mockResolvedValue({ id: "p1", key: "premium", isActive: false });

    const res = await PATCH(makeReq({ key: "premium", isActive: false }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.isActive).toBe(false);
    expect(prismaMock.plan.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "p1" },
        data: expect.objectContaining({ key: "premium", isActive: false }),
      }),
    );
  });

  it("refuses with 409 errors.plan.freeAlwaysActive when turning off the free plan", async () => {
    prismaMock.plan.findUnique.mockResolvedValue({ id: "p1", key: "free" });

    const res = await PATCH(makeReq({ isActive: false }), params);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body).toEqual({ success: false, error: "errors.plan.freeAlwaysActive" });
    expect(prismaMock.plan.update).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
    expect(mockedInvalidate).not.toHaveBeenCalled();
  });

  it("allows PATCH on the free plan when updating non-isActive fields", async () => {
    prismaMock.plan.update.mockResolvedValue({ id: "p1", key: "free", name: "X" });

    const res = await PATCH(makeReq({ name: "X" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.name).toBe("X");
  });

  it("allows PATCH on the free plan when sending isActive: true (as PlanFormDialog does)", async () => {
    prismaMock.plan.findUnique.mockResolvedValue({ key: "free" });
    prismaMock.plan.update.mockResolvedValue({
      id: "p1",
      key: "free",
      name: "Free",
      isActive: true,
    });

    const res = await PATCH(makeReq({ key: "free", name: "Free", isActive: true }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.isActive).toBe(true);
    expect(prismaMock.plan.findUnique).toHaveBeenCalledOnce();
    expect(prismaMock.plan.update).toHaveBeenCalledOnce();
  });
});

describe("DELETE /api/admin/plans/[id]", () => {
  it("deletes an unused plan and invalidates entitlements", async () => {
    prismaMock.plan.findUnique.mockResolvedValue({ id: "p1", key: "gold", isActive: false });
    prismaMock.user.count.mockResolvedValue(0);
    prismaMock.order.count.mockResolvedValue(0);
    prismaMock.plan.delete.mockResolvedValue({ id: "p1", key: "gold" });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "p1" });
    expect(mockedInvalidate).toHaveBeenCalledOnce();
    expect(mockedAudit).toHaveBeenCalledOnce();
  });

  it("refuses with 409 errors.plan.deactivateFirst when deleting an active plan", async () => {
    prismaMock.plan.findUnique.mockResolvedValue({ id: "p1", key: "gold", isActive: true });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body).toEqual({ success: false, error: "errors.plan.deactivateFirst" });
    expect(prismaMock.user.count).not.toHaveBeenCalled();
    expect(prismaMock.order.count).not.toHaveBeenCalled();
    expect(prismaMock.plan.delete).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
    expect(mockedInvalidate).not.toHaveBeenCalled();
  });

  it("refuses with 409 errors.plan.freeUndeletable when deleting the free plan", async () => {
    prismaMock.plan.findUnique.mockResolvedValue({ id: "p1", key: "free", isActive: true });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body).toEqual({ success: false, error: "errors.plan.freeUndeletable" });
    expect(prismaMock.plan.delete).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
    expect(mockedInvalidate).not.toHaveBeenCalled();
  });

  it("refuses with 409 errors.plan.inUse when at least 1 user is on the plan key", async () => {
    prismaMock.plan.findUnique.mockResolvedValue({ id: "p1", key: "gold", isActive: false });
    prismaMock.user.count.mockResolvedValue(1);
    prismaMock.order.count.mockResolvedValue(0);

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body).toEqual({ success: false, error: "errors.plan.inUse" });
    expect(prismaMock.plan.delete).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
    expect(mockedInvalidate).not.toHaveBeenCalled();
  });

  it("refuses with 409 errors.plan.inUse when 0 users and 1 order reference the plan key", async () => {
    prismaMock.plan.findUnique.mockResolvedValue({ id: "p1", key: "gold", isActive: false });
    prismaMock.user.count.mockResolvedValue(0);
    prismaMock.order.count.mockResolvedValue(1);

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body).toEqual({ success: false, error: "errors.plan.inUse" });
    expect(prismaMock.plan.delete).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
    expect(mockedInvalidate).not.toHaveBeenCalled();
  });

  it("maps a 403 from requireAdmin on DELETE", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(403);
  });
});
