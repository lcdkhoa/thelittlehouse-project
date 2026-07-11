import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET /api/admin/orders — filtered, paginated order list. Mocks prisma
 * + auth. Drives query params through a real URL on the fake request.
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

import { GET } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";

const mockedRequireAdmin = vi.mocked(requireAdmin);

function makeReq(query = ""): NextRequest {
  return {
    headers: new Headers(),
    url: `http://x/api/admin/orders${query}`,
  } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/admin/orders", () => {
  it("returns { orders, total } for an admin", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.order.findMany.mockResolvedValue([{ id: "o1", orderCode: "OC1" }]);
    prismaMock.order.count.mockResolvedValue(1);

    const res = await GET(makeReq());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ orders: [{ id: "o1", orderCode: "OC1" }], total: 1 });
  });

  it("builds a status + search filter from the query", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.order.findMany.mockResolvedValue([]);
    prismaMock.order.count.mockResolvedValue(0);

    await GET(makeReq("?status=PAID&q=foo"));

    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.status).toBe("PAID");
    expect(call.where.OR).toBeDefined();
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await GET(makeReq());
    expect(res.status).toBe(403);
  });
});
