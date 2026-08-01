import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for PATCH /api/account/profile — self-service profile update via Better
 * Auth. Mocks prisma, auth, and the Better Auth server API (`auth.api.updateUser`).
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
  return { AuthError, requireAuth: vi.fn() };
});

vi.mock("@/lib/auth-server", () => ({ auth: { api: { updateUser: vi.fn() } } }));

import { PATCH } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedUpdateUser = vi.mocked(auth.api.updateUser);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
});

describe("PATCH /api/account/profile", () => {
  it("updates the profile through Better Auth and returns the fresh row", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({ id: "u1", name: "New Name" });

    const res = await PATCH(makeReq({ name: "New Name" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.name).toBe("New Name");
    // Only the zod-validated data is forwarded (no mass-assignment).
    expect(mockedUpdateUser).toHaveBeenCalledWith(
      expect.objectContaining({ body: { name: "New Name" } }),
    );
  });

  it("returns 400 when no fields are provided", async () => {
    const res = await PATCH(makeReq({}));
    expect(res.status).toBe(400);
    expect(mockedUpdateUser).not.toHaveBeenCalled();
  });

  // D-313: the column is gone, so `username` is now an unknown key. zod strips
  // it, which must mean "never written" — not "written silently".
  it("strips a username key instead of writing it", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({ id: "u1", name: "New Name" });

    const res = await PATCH(makeReq({ name: "New Name", username: "jo_99" }));

    expect(res.status).toBe(200);
    expect(mockedUpdateUser).toHaveBeenCalledWith(
      expect.objectContaining({ body: { name: "New Name" } }),
    );
    const forwarded = mockedUpdateUser.mock.calls[0][0].body as Record<string, unknown>;
    expect(forwarded).not.toHaveProperty("username");
  });

  it("returns 400 when username is the only field sent (nothing left to update)", async () => {
    const res = await PATCH(makeReq({ username: "jo_99" }));
    expect(res.status).toBe(400);
    expect(mockedUpdateUser).not.toHaveBeenCalled();
  });

  it("returns 400 on an over-long phone (zod)", async () => {
    const res = await PATCH(makeReq({ phone: "lcdkhoa1992@gmail.com" }));
    expect(res.status).toBe(400);
    expect(mockedUpdateUser).not.toHaveBeenCalled();
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await PATCH(makeReq({ name: "x" }));
    expect(res.status).toBe(401);
  });
});
