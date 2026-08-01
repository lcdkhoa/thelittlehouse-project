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
    expect(call.where.status).toEqual({ in: ["PAID"] });
    expect(call.where.OR).toBeDefined();
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await GET(makeReq());
    expect(res.status).toBe(403);
  });

  it("builds a plan filter from the query", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.order.findMany.mockResolvedValue([]);
    prismaMock.order.count.mockResolvedValue(0);

    await GET(makeReq("?plan=premium"));

    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.planKey).toEqual({ in: ["premium"], mode: "insensitive" });
  });

  it("builds a createdAt lower bound from `from` alone", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.order.findMany.mockResolvedValue([]);
    prismaMock.order.count.mockResolvedValue(0);

    await GET(makeReq("?from=2026-01-01T00:00:00.000Z"));

    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.createdAt.gte).toEqual(new Date("2026-01-01T00:00:00.000Z"));
    expect(call.where.createdAt.lte).toBeUndefined();
  });

  it("builds a createdAt upper bound from `to` alone", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.order.findMany.mockResolvedValue([]);
    prismaMock.order.count.mockResolvedValue(0);

    await GET(makeReq("?to=2026-02-01T00:00:00.000Z"));

    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.createdAt.lte).toEqual(new Date("2026-02-01T00:00:00.000Z"));
    expect(call.where.createdAt.gte).toBeUndefined();
  });
});

describe("GET /api/admin/orders — lọc nhiều giá trị", () => {
  beforeEach(() => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.order.findMany.mockResolvedValue([]);
    prismaMock.order.count.mockResolvedValue(0);
  });

  it("status CSV → { in: [...] }", async () => {
    await GET(makeReq("?status=PENDING,PAID"));
    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.status).toEqual({ in: ["PENDING", "PAID"] });
  });

  it("URL cũ một giá trị vẫn lọc đúng — tương thích ngược", async () => {
    await GET(makeReq("?status=PAID"));
    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.status).toEqual({ in: ["PAID"] });
  });

  it("status rỗng KHÔNG được sinh { in: [] } — nếu không bảng sẽ trắng trơn", async () => {
    await GET(makeReq("?status="));
    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.status).toBeUndefined();
    expect("status" in call.where).toBe(false);
  });

  it("giá trị lạ bị lọc bỏ, không trả 400", async () => {
    const res = await GET(makeReq("?status=KHONG_TON_TAI,PAID"));
    expect(res.status).toBe(200);
    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.status).toEqual({ in: ["PAID"] });
  });

  it("toàn giá trị lạ → bỏ lọc hẳn, vẫn 200", async () => {
    const res = await GET(makeReq("?status=KHONG_TON_TAI"));
    expect(res.status).toBe(200);
    expect("status" in prismaMock.order.findMany.mock.calls[0][0].where).toBe(false);
  });

  it("lọc theo phương thức thanh toán", async () => {
    await GET(makeReq("?provider=VIETQR,MOMO"));
    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.provider).toEqual({ in: ["VIETQR", "MOMO"] });
  });

  it("lọc theo nhiều gói", async () => {
    await GET(makeReq("?plan=PREMIUM,ULTRA"));
    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.planKey).toEqual({ in: ["PREMIUM", "ULTRA"], mode: "insensitive" });
  });

  it("findMany và count dùng CÙNG một where — nếu lệch thì phân trang sai", async () => {
    await GET(makeReq("?status=PAID&provider=VIETQR"));
    expect(prismaMock.order.count.mock.calls[0][0].where).toEqual(
      prismaMock.order.findMany.mock.calls[0][0].where,
    );
  });
});
