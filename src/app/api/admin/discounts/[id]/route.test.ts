import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for GET|PATCH|DELETE /api/admin/discounts/[id] — read, update (with the
 * merged cross-field consistency re-check), and the in-use delete guard (409).
 * Mocks prisma, auth, and the audit seam; discount-core stays real.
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

vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { DELETE, GET, PATCH } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";

const mockedRequireAdmin = vi.mocked(requireAdmin);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "d1" }) };

/** A stored PERCENT discount used as the "existing" row for merge checks. */
function existing() {
  return {
    id: "d1",
    kind: "CODE",
    code: "SALE10",
    type: "PERCENT",
    value: 10,
    maxDiscountAmount: null,
    startsAt: null,
    endsAt: null,
  };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
});

describe("GET /api/admin/discounts/[id]", () => {
  it("returns the discount", async () => {
    prismaMock.discount.findUniqueOrThrow.mockResolvedValue({ id: "d1", code: "SALE10" });
    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.code).toBe("SALE10");
  });

  it("maps a 401 from requireAdmin (unauthenticated)", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(401, "Unauthorized"));
    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(401);
    expect(body.success).toBe(false);
  });
});

describe("PATCH /api/admin/discounts/[id]", () => {
  it("updates the discount value (consistency re-check passes)", async () => {
    prismaMock.discount.findUniqueOrThrow.mockResolvedValue(existing());
    prismaMock.discount.update.mockResolvedValue({ id: "d1", code: "SALE10", value: 20 });

    const res = await PATCH(makeReq({ value: 20 }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.value).toBe(20);
  });

  it("returns 400 when the merged row violates a cross-field rule", async () => {
    prismaMock.discount.findUniqueOrThrow.mockResolvedValue(existing());
    // PERCENT with value 150 → out of the 1–99 range on the merged consistency check.
    const res = await PATCH(makeReq({ value: 150 }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.discount.update).not.toHaveBeenCalled();
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await PATCH(makeReq({ value: 20 }), params);
    expect(res.status).toBe(403);
  });

  it("switches CODE→AUTO, clearing the code (kind provided, code blanked)", async () => {
    prismaMock.discount.findUniqueOrThrow.mockResolvedValue(existing());
    prismaMock.discount.update.mockResolvedValue({ id: "d1", kind: "AUTO", code: null });

    const res = await PATCH(makeReq({ kind: "AUTO", code: "" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.kind).toBe("AUTO");
    const call = prismaMock.discount.update.mock.calls[0][0];
    expect(call.data.kind).toBe("AUTO");
    expect(call.data.code).toBeNull();
  });

  it("rewrites the code on a CODE discount (kind + code both provided)", async () => {
    prismaMock.discount.findUniqueOrThrow.mockResolvedValue(existing());
    prismaMock.discount.update.mockResolvedValue({ id: "d1", kind: "CODE", code: "NEWCODE1" });

    const res = await PATCH(makeReq({ kind: "CODE", code: "newcode1" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.code).toBe("NEWCODE1");
    const call = prismaMock.discount.update.mock.calls[0][0];
    expect(call.data.kind).toBe("CODE");
    expect(call.data.code).toBe("NEWCODE1");
  });

  it("falls back to the existing row's value/window fields when only an unrelated field changes", async () => {
    prismaMock.discount.findUniqueOrThrow.mockResolvedValue(existing());
    prismaMock.discount.update.mockResolvedValue({ id: "d1", name: "Renamed" });

    const res = await PATCH(makeReq({ name: "Renamed" }), params);
    expect(res.status).toBe(200);
  });

  it("accepts explicit maxDiscountAmount/startsAt/endsAt overrides", async () => {
    prismaMock.discount.findUniqueOrThrow.mockResolvedValue(existing());
    prismaMock.discount.update.mockResolvedValue({ id: "d1", maxDiscountAmount: 50 });

    const res = await PATCH(
      makeReq({
        maxDiscountAmount: 50,
        startsAt: "2026-01-01T00:00:00.000Z",
        endsAt: "2026-02-01T00:00:00.000Z",
      }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.maxDiscountAmount).toBe(50);
  });
});

describe("DELETE /api/admin/discounts/[id]", () => {
  it("hard-deletes an unused discount", async () => {
    prismaMock.order.count.mockResolvedValue(0);
    prismaMock.discount.delete.mockResolvedValue({ id: "d1", code: "SALE10" });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(prismaMock.discount.delete).toHaveBeenCalledOnce();
  });

  it("refuses (409) to delete a discount that has orders", async () => {
    prismaMock.order.count.mockResolvedValue(3);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(409);
    expect(prismaMock.discount.delete).not.toHaveBeenCalled();
  });
});
