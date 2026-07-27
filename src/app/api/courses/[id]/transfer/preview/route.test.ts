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
  return { AuthError, requirePermission: vi.fn() };
});

vi.mock("@/lib/owner-transfer", () => ({
  resolveRecipient: vi.fn(),
  evaluateForCourse: vi.fn(),
}));

import { POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { evaluateForCourse, resolveRecipient } from "@/lib/owner-transfer";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedResolve = vi.mocked(resolveRecipient);
const mockedEvaluate = vi.mocked(evaluateForCourse);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "c1" }) };
const ownerCtx = { user: { id: "u-owner", role: "teacher" } };

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequirePermission.mockResolvedValue(ownerCtx as never);
});

describe("POST /api/courses/[id]/transfer/preview", () => {
  it("returns recipient + evaluation without creating anything", async () => {
    mockedResolve.mockResolvedValue({
      ok: true,
      user: {
        id: "t2",
        email: "t2@x.com",
        name: "Tara",
        tier: "premium",
        tierExpiresAt: null,
        themePreset: null,
        brandId: null,
      },
    });
    mockedEvaluate.mockResolvedValue({
      blockers: [],
      warnings: [{ code: "IMAGES_STAY_WITH_OLD_OWNER" }],
      effects: ["MEDIA_MOVED"],
    });

    const res = await POST(
      makeReq({ email: "t2@x.com", keepAsCoTeacher: true }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({
      recipient: { email: "t2@x.com", name: "Tara" },
      blockers: [],
      warnings: [{ code: "IMAGES_STAY_WITH_OLD_OWNER" }],
      effects: ["MEDIA_MOVED"],
    });
    expect(mockedRequirePermission).toHaveBeenCalledWith(
      expect.anything(),
      "update",
      "course",
      { courseId: "c1", requireOwner: true },
    );
    expect(mockedEvaluate).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ id: "t2" }),
      true,
    );
  });

  it("defaults keepAsCoTeacher to true when omitted", async () => {
    mockedResolve.mockResolvedValue({
      ok: true,
      user: {
        id: "t2",
        email: "t2@x.com",
        name: "Tara",
        tier: null,
        tierExpiresAt: null,
        themePreset: null,
        brandId: null,
      },
    });
    mockedEvaluate.mockResolvedValue({ blockers: [], warnings: [], effects: [] });

    await POST(makeReq({ email: "t2@x.com" }), params);

    expect(mockedEvaluate).toHaveBeenCalledWith("c1", expect.anything(), true);
  });

  it("returns 400 NOT_TEACHER for an ineligible email", async () => {
    mockedResolve.mockResolvedValue({ ok: false, code: "NOT_TEACHER" });
    const res = await POST(makeReq({ email: "x@x.com" }), params);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("NOT_TEACHER");
    expect(mockedEvaluate).not.toHaveBeenCalled();
  });

  it("returns 404 when the course no longer exists", async () => {
    mockedResolve.mockResolvedValue({
      ok: true,
      user: {
        id: "t2",
        email: "t2@x.com",
        name: "Tara",
        tier: null,
        tierExpiresAt: null,
        themePreset: null,
        brandId: null,
      },
    });
    mockedEvaluate.mockResolvedValue(null);

    const res = await POST(makeReq({ email: "t2@x.com", keepAsCoTeacher: false }), params);
    expect(res.status).toBe(404);
  });

  it("maps an RBAC denial to 403", async () => {
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq({ email: "t2@x.com" }), params);
    expect(res.status).toBe(403);
  });

  it("rejects an invalid email body with 400", async () => {
    const res = await POST(makeReq({ email: "not-an-email" }), params);
    expect(res.status).toBe(400);
    expect(mockedResolve).not.toHaveBeenCalled();
  });
});
