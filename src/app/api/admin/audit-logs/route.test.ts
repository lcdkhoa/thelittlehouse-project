import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET /api/admin/audit-logs — filtered, paginated audit trail. Mocks
 * prisma + auth.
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
    url: `http://x/api/admin/audit-logs${query}`,
  } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/admin/audit-logs", () => {
  it("returns { logs, total } for an admin", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.adminAuditLog.findMany.mockResolvedValue([{ id: "log1", action: "user.ban" }]);
    prismaMock.adminAuditLog.count.mockResolvedValue(1);

    const res = await GET(makeReq());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ logs: [{ id: "log1", action: "user.ban" }], total: 1 });
  });

  it("filters by action + actor from the query", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.adminAuditLog.findMany.mockResolvedValue([]);
    prismaMock.adminAuditLog.count.mockResolvedValue(0);

    await GET(makeReq("?action=user.ban&actor=admin@x"));

    const where = prismaMock.adminAuditLog.findMany.mock.calls[0][0].where;
    expect(where.action).toBe("user.ban");
    expect(where.actorEmail).toEqual({ contains: "admin@x", mode: "insensitive" });
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await GET(makeReq());
    expect(res.status).toBe(403);
  });

  it("builds a createdAt lower bound from `from` alone", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.adminAuditLog.findMany.mockResolvedValue([]);
    prismaMock.adminAuditLog.count.mockResolvedValue(0);

    await GET(makeReq("?from=2026-01-01T00:00:00.000Z"));

    const where = prismaMock.adminAuditLog.findMany.mock.calls[0][0].where;
    expect(where.createdAt.gte).toEqual(new Date("2026-01-01T00:00:00.000Z"));
    expect(where.createdAt.lte).toBeUndefined();
  });

  it("builds a createdAt upper bound from `to` alone", async () => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.adminAuditLog.findMany.mockResolvedValue([]);
    prismaMock.adminAuditLog.count.mockResolvedValue(0);

    await GET(makeReq("?to=2026-02-01T00:00:00.000Z"));

    const where = prismaMock.adminAuditLog.findMany.mock.calls[0][0].where;
    expect(where.createdAt.lte).toEqual(new Date("2026-02-01T00:00:00.000Z"));
    expect(where.createdAt.gte).toBeUndefined();
  });
});
