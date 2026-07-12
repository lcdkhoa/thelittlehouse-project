import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for PATCH /api/account/theme — self-service theme-skin preference.
 * Setting a theme is gated on customize_appearance; clearing (null) is free.
 */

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
vi.mock("@/lib/entitlements", () => {
  class FeatureError extends Error {
    status = 403;
  }
  return { FeatureError, requireFeature: vi.fn() };
});
vi.mock("@/lib/auth-server", () => ({ auth: { api: { updateUser: vi.fn() } } }));

import { PATCH } from "./route";
import { requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { requireFeature } from "@/lib/entitlements";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequireFeature = vi.mocked(requireFeature);
const mockedUpdateUser = vi.mocked(auth.api.updateUser);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
});

describe("PATCH /api/account/theme", () => {
  it("sets a valid theme after the feature gate", async () => {
    const res = await PATCH(makeReq({ themePreset: "hoc-vui" }));
    expect(mockedRequireFeature).toHaveBeenCalledWith(expect.anything(), "customize_appearance");
    expect(mockedUpdateUser).toHaveBeenCalledWith(
      expect.objectContaining({ body: { themePreset: "hoc-vui" } }),
    );
    expect(res.status).toBe(200);
  });

  it("clears the theme WITHOUT the feature gate", async () => {
    const res = await PATCH(makeReq({ themePreset: null }));
    expect(mockedRequireFeature).not.toHaveBeenCalled();
    expect(mockedUpdateUser).toHaveBeenCalledWith(
      expect.objectContaining({ body: { themePreset: null } }),
    );
    expect(res.status).toBe(200);
  });

  it("rejects an unknown theme id", async () => {
    const res = await PATCH(makeReq({ themePreset: "rainbow" }));
    expect(res.status).toBe(400);
    expect(mockedUpdateUser).not.toHaveBeenCalled();
  });
});
