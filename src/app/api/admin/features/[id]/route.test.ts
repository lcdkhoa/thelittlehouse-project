import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for PATCH|DELETE /api/admin/features/[id] — update, and the registry
 * delete-guard (409 when the key is code-referenced in FEATURE_REGISTRY). Mocks
 * prisma, auth, entitlement-cache invalidation, and the audit seam. `featureDef`
 * (from @/configs/features) stays real so the 409 guard is exercised honestly.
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
import { FEATURES } from "@/configs/features";

const mockedRequireAdmin = vi.mocked(requireAdmin);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "f1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
});

describe("PATCH /api/admin/features/[id]", () => {
  it("updates a feature", async () => {
    prismaMock.feature.update.mockResolvedValue({ id: "f1", key: "autosave" });
    const res = await PATCH(makeReq({ name: "Autosave (edit)" }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.key).toBe("autosave");
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await PATCH(makeReq({ name: "x" }), params);
    expect(res.status).toBe(403);
  });
});

describe("DELETE /api/admin/features/[id]", () => {
  it("deletes a feature whose key is NOT in the registry", async () => {
    prismaMock.feature.findUnique.mockResolvedValue({ id: "f1", key: "legacy_only_flag" });
    prismaMock.feature.delete.mockResolvedValue({ id: "f1", key: "legacy_only_flag" });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(prismaMock.feature.delete).toHaveBeenCalledOnce();
  });

  it("refuses (409) to delete a code-referenced feature key", async () => {
    // A real FEATURES key → featureDef() resolves → guard fires.
    prismaMock.feature.findUnique.mockResolvedValue({ id: "f1", key: FEATURES.AUTOSAVE });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(409);
    expect(prismaMock.feature.delete).not.toHaveBeenCalled();
  });

  it("returns 404 when the feature is missing", async () => {
    prismaMock.feature.findUnique.mockResolvedValue(null);
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
  });
});
