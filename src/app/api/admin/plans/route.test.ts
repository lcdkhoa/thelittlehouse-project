import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET|POST /api/admin/plans — list plans + create (with a monthly
 * PlanPrice inside a transaction). Mocks prisma, auth, entitlement-cache
 * invalidation, and the audit seam.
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

import { GET, POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { invalidateEntitlements } from "@/lib/entitlements";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedInvalidate = vi.mocked(invalidateEntitlements);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/admin/plans", () => {
  it("lists plans by rank for an admin", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.plan.findMany.mockResolvedValue([{ id: "p1", key: "free" }]);

    const res = await GET(makeReq());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual([{ id: "p1", key: "free" }]);
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await GET(makeReq());
    expect(res.status).toBe(403);
  });
});

describe("POST /api/admin/plans", () => {
  it("creates a plan with a price row per term and invalidates entitlements", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.plan.create.mockResolvedValue({ id: "p9", key: "gold" });
    prismaMock.planPrice.upsert.mockResolvedValue({});

    const res = await POST(
      makeReq({
        key: "gold",
        name: "Gold",
        rank: 3,
        prices: {
          MONTH: { amount: 99000 },
          YEAR: { amount: 950000, showSaving: true, savingPct: null },
        },
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.id).toBe("p9");
    expect(prismaMock.planPrice.upsert).toHaveBeenCalledTimes(2);
    expect(mockedInvalidate).toHaveBeenCalledOnce();
  });

  it("skips the price rows when prices is omitted", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.plan.create.mockResolvedValue({ id: "p10", key: "silver" });

    const res = await POST(makeReq({ key: "silver", name: "Silver", rank: 2 }));
    expect(res.status).toBe(201);
    expect(prismaMock.planPrice.upsert).not.toHaveBeenCalled();
  });

  it("returns 400 on an invalid key (zod)", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    const res = await POST(makeReq({ key: "Bad Key!", name: "X", rank: 1 }));
    expect(res.status).toBe(400);
    expect(prismaMock.plan.create).not.toHaveBeenCalled();
  });
});
