import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for PUT /api/admin/plan-features — set one matrix cell (upsert), with the
 * value normalized against the feature's valueType. Mocks prisma, auth,
 * entitlement-cache invalidation, and the audit seam.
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

import { PUT } from "./route";
import { requireAdmin } from "@/lib/auth";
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

describe("PUT /api/admin/plan-features", () => {
  it("upserts a boolean cell (value normalized to null)", async () => {
    prismaMock.feature.findUnique.mockResolvedValue({ valueType: "boolean", enumOptions: [] });
    prismaMock.planFeature.upsert.mockResolvedValue({
      planId: "p1",
      featureId: "f1",
      enabled: true,
    });

    const res = await PUT(makeReq({ planId: "p1", featureId: "f1", enabled: true }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.enabled).toBe(true);
    expect(prismaMock.planFeature.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ value: null }) }),
    );
    expect(mockedInvalidate).toHaveBeenCalledOnce();
  });

  it("upserts a number cell with an integer-string value", async () => {
    prismaMock.feature.findUnique.mockResolvedValue({ valueType: "number", enumOptions: [] });
    prismaMock.planFeature.upsert.mockResolvedValue({ value: "30" });

    const res = await PUT(makeReq({ planId: "p1", featureId: "f1", enabled: true, value: "30" }));
    expect(res.status).toBe(200);
    expect(prismaMock.planFeature.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: expect.objectContaining({ value: "30" }) }),
    );
  });

  it("rejects a non-integer number value (400)", async () => {
    prismaMock.feature.findUnique.mockResolvedValue({ valueType: "number", enumOptions: [] });
    const res = await PUT(makeReq({ planId: "p1", featureId: "f1", enabled: true, value: "abc" }));
    expect(res.status).toBe(400);
    expect(prismaMock.planFeature.upsert).not.toHaveBeenCalled();
  });

  it("rejects an enum value outside the feature's options (400)", async () => {
    prismaMock.feature.findUnique.mockResolvedValue({ valueType: "enum", enumOptions: ["a", "b"] });
    const res = await PUT(makeReq({ planId: "p1", featureId: "f1", enabled: true, value: "z" }));
    expect(res.status).toBe(400);
  });

  it("returns 404 when the feature is missing", async () => {
    prismaMock.feature.findUnique.mockResolvedValue(null);
    const res = await PUT(makeReq({ planId: "p1", featureId: "f1", enabled: true }));
    expect(res.status).toBe(404);
  });

  it("returns 400 on a missing planId (zod)", async () => {
    const res = await PUT(makeReq({ featureId: "f1", enabled: true }));
    expect(res.status).toBe(400);
  });
});
