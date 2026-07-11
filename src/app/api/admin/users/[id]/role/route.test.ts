import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * Tests for PATCH /api/admin/users/[id]/role — set student↔teacher with the
 * self-change + last-admin guardrails. Mocks prisma, auth (real AuthError), the
 * Better Auth server admin API, and the audit-log seam.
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

vi.mock("@/lib/auth-server", () => ({ auth: { api: { setRole: vi.fn() } } }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { PATCH } from "./route";
import { requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedSetRole = vi.mocked(auth.api.setRole);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "u-target" }) };
const admin = { id: "admin1" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue(admin as never);
});

describe("PATCH /api/admin/users/[id]/role", () => {
  it("promotes a student to teacher", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u-target",
      email: "t@x.com",
      role: "student",
    });

    const res = await PATCH(makeReq({ role: "teacher" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "u-target", role: "teacher" });
    expect(mockedSetRole).toHaveBeenCalledOnce();
  });

  it("refuses changing your own role (403)", async () => {
    const res = await PATCH(makeReq({ role: "teacher" }), {
      params: Promise.resolve({ id: "admin1" }),
    });
    expect(res.status).toBe(403);
    expect(mockedSetRole).not.toHaveBeenCalled();
  });

  it("refuses demoting the last admin (403)", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u-target",
      email: "t@x.com",
      role: "admin",
    });
    prismaMock.user.count.mockResolvedValue(1);

    const res = await PATCH(makeReq({ role: "teacher" }), params);
    expect(res.status).toBe(403);
    expect(mockedSetRole).not.toHaveBeenCalled();
  });

  it("returns 404 when the target is missing", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await PATCH(makeReq({ role: "teacher" }), params);
    expect(res.status).toBe(404);
  });

  it("returns 400 on an invalid role (zod)", async () => {
    const res = await PATCH(makeReq({ role: "admin" }), params);
    expect(res.status).toBe(400);
    expect(mockedSetRole).not.toHaveBeenCalled();
  });
});
