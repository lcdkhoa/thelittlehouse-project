import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for PATCH|DELETE /api/admin/users/[id] — admin edit/delete of a user via
 * Better Auth. Mocks prisma, auth, the Better Auth server admin API, and the
 * audit-log seam.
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

vi.mock("@/lib/auth-server", () => ({
  auth: { api: { adminUpdateUser: vi.fn(), removeUser: vi.fn() } },
}));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { DELETE, PATCH } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedUpdate = vi.mocked(auth.api.adminUpdateUser);
const mockedRemove = vi.mocked(auth.api.removeUser);
const mockedAudit = vi.mocked(logAdminAction);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "u-target" }) };
const admin = { id: "admin1", email: "a@x.com" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("PATCH /api/admin/users/[id]", () => {
  it("updates the target user and audits", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({ id: "u-target", email: "t@x.com" });

    const res = await PATCH(makeReq({ name: "Renamed" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({ id: "u-target", name: "Renamed" });
    expect(mockedUpdate).toHaveBeenCalledOnce();
    expect(mockedAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "user.update" }));
  });

  it("returns 404 when the target is missing", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue(null);

    const res = await PATCH(makeReq({ name: "x" }), params);
    expect(res.status).toBe(404);
    expect(mockedUpdate).not.toHaveBeenCalled();
  });

  it("returns 400 on an invalid email (zod)", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    const res = await PATCH(makeReq({ email: "not-an-email" }), params);
    expect(res.status).toBe(400);
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await PATCH(makeReq({ name: "x" }), params);
    expect(res.status).toBe(403);
  });

  it("blocks changing another admin's email with 403 CANNOT_CHANGE_ADMIN_EMAIL", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u-target",
      email: "other-admin@x.com",
      name: "Other Admin",
      tier: "free",
      role: "admin",
    });

    const res = await PATCH(makeReq({ email: "hijack@x.com" }), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error).toBe("CANNOT_CHANGE_ADMIN_EMAIL");
    expect(body.field).toBe("email");
    expect(mockedUpdate).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
  });

  it("allows renaming another admin when email is unchanged (case-insensitive)", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u-target",
      email: "Other-Admin@x.com",
      name: "Other Admin",
      tier: "free",
      role: "admin",
    });

    const res = await PATCH(makeReq({ name: "Updated Name", email: "OTHER-ADMIN@X.COM" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({ id: "u-target", name: "Updated Name" });
    expect(mockedUpdate).toHaveBeenCalledOnce();
    expect(mockedAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "user.update" }));
  });

  it("allows an admin to change their own email", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({
      id: "admin1",
      email: "a@x.com",
      name: "Admin",
      tier: "free",
      role: "admin",
    });

    const res = await PATCH(makeReq({ email: "new-self@x.com" }), {
      params: Promise.resolve({ id: "admin1" }),
    });

    expect(res.status).toBe(200);
    expect(mockedUpdate).toHaveBeenCalledOnce();
    expect(mockedAudit).toHaveBeenCalledOnce();
  });

  it("allows an admin to change a teacher or student email", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u-target",
      email: "teacher@x.com",
      name: "Teacher",
      tier: "free",
      role: "teacher",
    });

    const res = await PATCH(makeReq({ email: "new-teacher@x.com" }), params);

    expect(res.status).toBe(200);
    expect(mockedUpdate).toHaveBeenCalledOnce();
  });

  it("returns 400 when email exceeds 254 characters", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    const longLocal = "a".repeat(245);
    const longEmail = `${longLocal}@example.com`; // 257 chars > 254
    const res = await PATCH(makeReq({ email: longEmail }), params);
    expect(res.status).toBe(400);
    expect(mockedUpdate).not.toHaveBeenCalled();
  });

  it("allows another admin when email has surrounding whitespace matching stored email after trim+lowercase", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u-target",
      email: "other-admin@x.com",
      name: "Other Admin",
      tier: "free",
      role: "admin",
    });

    const res = await PATCH(makeReq({ email: "  OTHER-ADMIN@x.com  " }), params);
    expect(res.status).toBe(200);
    expect(mockedUpdate).toHaveBeenCalledOnce();
  });

  it("does not raise CANNOT_CHANGE_ADMIN_EMAIL when email is absent", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u-target",
      email: "other-admin@x.com",
      name: "Other Admin",
      tier: "free",
      role: "admin",
    });

    const res = await PATCH(makeReq({}), params);
    const body = await res.json();
    expect(res.status).not.toBe(403);
    expect(body.error).not.toBe("CANNOT_CHANGE_ADMIN_EMAIL");
  });
});

describe("DELETE /api/admin/users/[id]", () => {
  it("deletes the target user and audits", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({ id: "u-target", email: "t@x.com" });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "u-target", deleted: true });
    expect(mockedRemove).toHaveBeenCalledOnce();
    expect(mockedAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "user.delete" }));
  });

  it("refuses self-deletion (400)", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    const selfParams = { params: Promise.resolve({ id: "admin1" }) };

    const res = await DELETE(makeReq(), selfParams);
    expect(res.status).toBe(400);
    expect(mockedRemove).not.toHaveBeenCalled();
  });

  it("returns 404 when the target is missing", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
  });
});
