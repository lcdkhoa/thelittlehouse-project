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

vi.mock("@/lib/entitlements", () => ({
  requireFeature: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/session-cache", () => ({
  refreshUserSessionCache: vi.fn(),
}));

import { Prisma } from "@prisma/client";
import { PATCH } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { requireFeature } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";
import { prisma } from "@/lib/prisma";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedUpdateUser = vi.mocked(auth.api.updateUser);
const mockedRequireFeature = vi.mocked(requireFeature);
const mockedUserUpdate = vi.mocked(prisma.user.update);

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

    expect(res.status).toBe(401);
  });
});

describe("PATCH /api/account/theme — pattern intensity (D-354 pha 4)", () => {
  beforeEach(() => {
    mockedRequireAuth.mockResolvedValue(studentUser as never);
    mockedUpdateUser.mockResolvedValue({} as never);
  });

  it("accepts a pattern-only PATCH from a free student — no tier gate", async () => {
    const res = await PATCH(makeReq({ patternIntensity: "flat" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.patternIntensity).toBe("flat");
  });

  // ⚠ Đây là bẫy D-279/280 ở dạng route: nếu schema đặt `.default("soft")` cho
  // `patternIntensity`, thì một PATCH chỉ đổi theme sẽ ÂM THẦM ghi đè độ đậm về
  // mặc định — người dùng đang để "Nền phẳng" đổi skin xong tự dưng thấy hoa văn.
  it("changing only the theme must NOT touch the pattern intensity", async () => {
    await PATCH(makeReq({ themePreset: "muc-tim" }));

    const sent = mockedUpdateUser.mock.calls[0][0] as { body: Record<string, unknown> };
    expect(sent.body).toEqual({ themePreset: "muc-tim" });
    expect(Object.keys(sent.body)).not.toContain("patternIntensity");
  });

  it("changing only the intensity must NOT touch the theme preset", async () => {
    await PATCH(makeReq({ patternIntensity: "bold" }));

    const sent = mockedUpdateUser.mock.calls[0][0] as { body: Record<string, unknown> };
    expect(sent.body).toEqual({ patternIntensity: "bold" });
    expect(Object.keys(sent.body)).not.toContain("themePreset");
  });

  it("can set both in one call", async () => {
    const res = await PATCH(makeReq({ themePreset: "bang-xanh", patternIntensity: "soft" }));

    expect(res.status).toBe(200);
    const sent = mockedUpdateUser.mock.calls[0][0] as { body: Record<string, unknown> };
    expect(sent.body).toEqual({ themePreset: "bang-xanh", patternIntensity: "soft" });
  });

  it("returns 400 for an intensity outside the three choices", async () => {
    const res = await PATCH(makeReq({ patternIntensity: "extreme" }));

    expect(res.status).toBe(400);
    expect(mockedUpdateUser).not.toHaveBeenCalled();
  });

  it("returns 400 for a raw opacity number instead of a named choice", async () => {
    const res = await PATCH(makeReq({ patternIntensity: 0.55 }));

    expect(res.status).toBe(400);
  });

  it("returns 400 for an empty body rather than writing nothing and reporting success", async () => {
    const res = await PATCH(makeReq({}));

    expect(res.status).toBe(400);
    expect(mockedUpdateUser).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/account/theme — themeOverrides (Theme 2.0 step 5)", () => {
  it("free + non-null themeOverrides → 403 FEATURE_LOCKED, nothing written", async () => {
    mockedRequireAuth.mockResolvedValue(studentUser as never);
    mockedRequireFeature.mockRejectedValue(new FeatureError("customize_appearance", "premium"));

    const res = await PATCH(makeReq({ themeOverrides: { radiusScale: 0.5 } }));
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
    expect(mockedUserUpdate).not.toHaveBeenCalled();
    expect(mockedUpdateUser).not.toHaveBeenCalled();
  });

  it("free + null themeOverrides (Restore defaults) → 200 and writes Prisma.DbNull without gating", async () => {
    mockedRequireAuth.mockResolvedValue(studentUser as never);
    mockedUserUpdate.mockResolvedValue({} as never);

    const res = await PATCH(makeReq({ themeOverrides: null }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ themeOverrides: null });
    expect(mockedRequireFeature).not.toHaveBeenCalled();
    expect(mockedUserUpdate).toHaveBeenCalledWith({
      where: { id: "std1" },
      data: { themeOverrides: Prisma.DbNull },
    });
  });

  it("premium + valid themeOverrides → 200 with stripped patch", async () => {
    mockedRequireAuth.mockResolvedValue({ ...studentUser, tier: "premium" } as never);
    mockedRequireFeature.mockResolvedValue(undefined);
    mockedUserUpdate.mockResolvedValue({} as never);

    const res = await PATCH(
      makeReq({ themeOverrides: { radiusScale: 0.5, learnLayout: "board", unknownKey: 1 } }),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(mockedRequireFeature).toHaveBeenCalledWith(expect.anything(), "customize_appearance");
    expect(body.data).toEqual({
      themeOverrides: { radiusScale: 0.5, learnLayout: "board" },
    });
    expect(mockedUserUpdate).toHaveBeenCalledWith({
      where: { id: "std1" },
      data: { themeOverrides: { radiusScale: 0.5, learnLayout: "board" } },
    });
  });

  it("allowed by the gate + non-null themeOverrides → 200 and writes", async () => {
    mockedRequireAuth.mockResolvedValue({
      ...studentUser,
      role: "admin",
      tier: "free",
    } as never);
    mockedRequireFeature.mockResolvedValue(undefined);
    mockedUserUpdate.mockResolvedValue({} as never);

    const res = await PATCH(makeReq({ themeOverrides: { density: "airy" } }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ themeOverrides: { density: "airy" } });
  });

  it("PATCH with only themePreset does NOT touch themeOverrides", async () => {
    mockedRequireAuth.mockResolvedValue(studentUser as never);
    mockedUpdateUser.mockResolvedValue({} as never);

    const res = await PATCH(makeReq({ themePreset: "hop-mau" }));
    expect(res.status).toBe(200);
    expect(mockedUserUpdate).not.toHaveBeenCalled();
  });
});
