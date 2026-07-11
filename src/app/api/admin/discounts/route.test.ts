import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET|POST /api/admin/discounts — list + create a CODE discount. Mocks
 * prisma, auth, and the audit seam; `normalizeDiscountCode` (discount-core) is
 * pure and stays real.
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

import { GET, POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";

const mockedRequireAdmin = vi.mocked(requireAdmin);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
});

describe("GET /api/admin/discounts", () => {
  it("lists discounts with order counts", async () => {
    prismaMock.discount.findMany.mockResolvedValue([{ id: "d1", code: "SALE10" }]);
    const res = await GET(makeReq());
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual([{ id: "d1", code: "SALE10" }]);
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await GET(makeReq());
    expect(res.status).toBe(403);
  });
});

describe("POST /api/admin/discounts", () => {
  it("creates a PERCENT code discount (normalized code)", async () => {
    prismaMock.discount.create.mockResolvedValue({ id: "d9", code: "SALE10" });

    const res = await POST(
      makeReq({ code: "sale10", name: "Ten off", type: "PERCENT", value: 10 }),
    );
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.id).toBe("d9");
    // code is normalized (upper-cased) before insert.
    expect(prismaMock.discount.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ kind: "CODE", code: "SALE10" }) }),
    );
  });

  it("returns 400 on an invalid value (zod)", async () => {
    const res = await POST(makeReq({ code: "sale", name: "x", type: "PERCENT", value: 0 }));
    expect(res.status).toBe(400);
    expect(prismaMock.discount.create).not.toHaveBeenCalled();
  });
});
