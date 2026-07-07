import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET|POST /api/admin/features — list + create feature rows. Mocks
 * prisma, auth, entitlement-cache invalidation, and the audit seam.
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
  mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
});

describe("GET /api/admin/features", () => {
  it("lists features by order", async () => {
    prismaMock.feature.findMany.mockResolvedValue([{ id: "f1", key: "autosave" }]);
    const res = await GET(makeReq());
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual([{ id: "f1", key: "autosave" }]);
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await GET(makeReq());
    expect(res.status).toBe(403);
  });
});

describe("POST /api/admin/features", () => {
  it("creates a feature and invalidates entitlements", async () => {
    prismaMock.feature.create.mockResolvedValue({ id: "f9", key: "new_flag" });

    const res = await POST(makeReq({ key: "new_flag", name: "New Flag" }));
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.id).toBe("f9");
    expect(mockedInvalidate).toHaveBeenCalledOnce();
  });

  it("returns 400 on an invalid key (zod)", async () => {
    const res = await POST(makeReq({ key: "Bad Key", name: "X" }));
    expect(res.status).toBe(400);
    expect(prismaMock.feature.create).not.toHaveBeenCalled();
  });
});
