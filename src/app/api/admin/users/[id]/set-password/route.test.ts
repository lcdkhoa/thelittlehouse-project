import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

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

vi.mock("@/lib/auth-server", () => ({ auth: { api: { setUserPassword: vi.fn() } } }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedSetPassword = vi.mocked(auth.api.setUserPassword);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "u-target" }) };
const admin = { id: "admin1", email: "admin@x.com" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue(admin as never);
});

describe("POST /api/admin/users/[id]/set-password", () => {
  it("sets a new random password and returns it once", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ email: "t@x.com" });
    mockedSetPassword.mockResolvedValue({} as never);

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.id).toBe("u-target");
    expect(body.data.password).toHaveLength(12);
    expect(mockedSetPassword).toHaveBeenCalledWith({
      headers: expect.anything(),
      body: { userId: "u-target", newPassword: body.data.password },
    });
  });

  it("returns 404 when the target is missing", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(404);
    expect(mockedSetPassword).not.toHaveBeenCalled();
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
  });
});
