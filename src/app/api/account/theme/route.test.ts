import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

vi.mock("@/lib/auth-server", () => ({
  auth: {
    api: {
      updateUser: vi.fn(),
    },
  },
}));

import { PATCH } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedUpdateUser = vi.mocked(auth.api.updateUser);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const studentUser = { id: "std1", email: "student@x.com", role: "student", tier: "free" };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PATCH /api/account/theme (Pha 3 - D-356)", () => {
  it("allows free student to set theme skin without entitlement gate", async () => {
    mockedRequireAuth.mockResolvedValue(studentUser as never);
    mockedUpdateUser.mockResolvedValue({} as never);

    const res = await PATCH(makeReq({ themePreset: "hop-mau" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.themePreset).toBe("hop-mau");
    expect(mockedUpdateUser).toHaveBeenCalledWith({
      body: { themePreset: "hop-mau" },
      headers: expect.any(Headers),
    });
  });

  it("allows clearing theme (null)", async () => {
    mockedRequireAuth.mockResolvedValue(studentUser as never);
    mockedUpdateUser.mockResolvedValue({} as never);

    const res = await PATCH(makeReq({ themePreset: null }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.themePreset).toBe(null);
  });

  it("returns 400 for invalid theme preset", async () => {
    mockedRequireAuth.mockResolvedValue(studentUser as never);

    const res = await PATCH(makeReq({ themePreset: "invalid-theme-id" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
  });

  it("returns 401 when requireAuth throws AuthError", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Unauthorized"));

    const res = await PATCH(makeReq({ themePreset: "muc-tim" }));
    const body = await res.json();

    expect(res.status).toBe(401);
  });
});
