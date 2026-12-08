import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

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

// requireFeatureForTier is the real gate; we drive it per-test. FeatureError itself
// comes from entitlements-core (unmocked) so handleApiError still maps it to 403.
vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { GET, PUT } from "./route";
import { requireAuth } from "@/lib/auth";
import { requireFeatureForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequireFeatureForTier = vi.mocked(requireFeatureForTier);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

function makeReq(body?: unknown): NextRequest {
  return {
    headers: new Headers(),
    method: "PUT",
    url: "http://localhost/api/courses/c1/proctor",
    json: async () => body,
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "c1" }) };

const owner = { id: "u-teacher", role: "teacher", email: "t@example.com" };
const validBody = {
  enabled: true,
  awayGraceSeconds: 90,
  pledgeText: "Đã hiểu và không vi phạm",
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue(owner as never);
  mockedRequireFeatureForTier.mockResolvedValue(undefined);
});

describe("PUT /api/courses/[id]/proctor", () => {
  it("rejects a free-tier owner enabling proctoring with FEATURE_LOCKED", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      owner: { tier: "free" },
    } as never);
    mockedRequireFeatureForTier.mockRejectedValue(
      new FeatureError("quiz_proctoring", { key: "premium", name: "Premium" }),
    );

    const res = await PUT(makeReq(validBody), params);

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.code).toBe("FEATURE_LOCKED");
    expect(json.feature).toBe("quiz_proctoring");
    expect(prismaMock.courseProctorConfig.upsert).not.toHaveBeenCalled();
  });

  it("lets a free-tier owner DISABLE proctoring — the downgrade escape hatch", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      owner: { tier: "free" },
    } as never);
    prismaMock.courseProctorConfig.upsert.mockResolvedValue({ enabled: false } as never);

    const res = await PUT(makeReq({ ...validBody, enabled: false }), params);

    expect(res.status).toBe(200);
    // The gate must never even be consulted on the disable path.
    expect(mockedRequireFeatureForTier).not.toHaveBeenCalled();
    expect(prismaMock.courseProctorConfig.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { courseId: "c1" },
        update: expect.objectContaining({ enabled: false }),
      }),
    );
  });

  it("rejects a non-owner, non-admin with 403", async () => {
    mockedRequireAuth.mockResolvedValue({ ...owner, id: "u-stranger" } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      owner: { tier: "premium" },
    } as never);

    const res = await PUT(makeReq(validBody), params);

    expect(res.status).toBe(403);
    expect(prismaMock.courseProctorConfig.upsert).not.toHaveBeenCalled();
  });

  it("saves for a premium owner", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      owner: { tier: "premium" },
    } as never);
    prismaMock.courseProctorConfig.upsert.mockResolvedValue({ ...validBody } as never);

    const res = await PUT(makeReq(validBody), params);

    expect(res.status).toBe(200);
    expect(mockedRequireFeatureForTier).toHaveBeenCalledWith("premium", "quiz_proctoring");
  });

  it("records UPDATE proctor edit log", async () => {
    prismaMock.course.findUnique
      .mockResolvedValueOnce({
        ownerId: "u-teacher",
        owner: { tier: "premium" },
      } as never)
      .mockResolvedValueOnce({ title: "Khóa Proctor" } as never);
    prismaMock.courseProctorConfig.upsert.mockResolvedValue({ ...validBody } as never);

    const res = await PUT(makeReq(validBody), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-teacher", impersonatedBy: undefined },
      targetType: "COURSE",
      targetId: "c1",
      targetLabel: expect.any(Function),
      action: "UPDATE",
      fields: ["proctor"],
    });
    const labelFn = mockedRecordCourseEdit.mock.calls[0][0].targetLabel as () => Promise<unknown>;
    await expect(labelFn()).resolves.toBe("Khóa Proctor");
  });
});

describe("GET /api/courses/[id]/proctor", () => {
  it("returns null when the course has no config", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      owner: { tier: "premium" },
    } as never);
    prismaMock.courseProctorConfig.findUnique.mockResolvedValue(null as never);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toBeNull();
    // Reading is never gated — a downgraded owner must still be able to see (and clear) it.
    expect(mockedRequireFeatureForTier).not.toHaveBeenCalled();
  });
});
