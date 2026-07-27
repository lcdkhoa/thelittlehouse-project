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
  return { AuthError, requirePermission: vi.fn() };
});

vi.mock("@/lib/owner-transfer", () => ({
  resolveRecipient: vi.fn(),
  getCooldown: vi.fn(),
  evaluateForCourse: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {
    constructor(message = "Too many requests") {
      super(message);
      this.name = "RateLimitError";
    }
  }
  return { enforceRateLimit: vi.fn(), RateLimitError };
});
vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/email/templates", () => ({ ownerTransferInviteEmail: vi.fn(() => ({})) }));
vi.mock("@/brands/registry", () => ({ getBrand: vi.fn(() => ({ id: "nha-nho" })) }));

import { DELETE, GET, POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { evaluateForCourse, getCooldown, resolveRecipient } from "@/lib/owner-transfer";
import { enforceRateLimit, RateLimitError } from "@/lib/rate-limit";
import { createTransactionalNotification } from "@/lib/notifications";
import { sendEmail } from "@/lib/email";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedResolve = vi.mocked(resolveRecipient);
const mockedCooldown = vi.mocked(getCooldown);
const mockedEvaluate = vi.mocked(evaluateForCourse);
const mockedRateLimit = vi.mocked(enforceRateLimit);
const mockedNotify = vi.mocked(createTransactionalNotification);
const mockedSendEmail = vi.mocked(sendEmail);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "c1" }) };
const ownerCtx = { user: { id: "u-owner", email: "o@x.com", role: "teacher" } };

const teacherRecipient = {
  ok: true as const,
  user: {
    id: "t2",
    email: "t2@x.com",
    name: "Tara",
    tier: "premium",
    tierExpiresAt: null,
    themePreset: null,
    brandId: "nha-nho",
  },
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequirePermission.mockResolvedValue(ownerCtx as never);
  mockedRateLimit.mockResolvedValue(undefined as never);
  mockedCooldown.mockResolvedValue({
    blocked: false,
    availableAt: null,
    lastFromUserId: null,
  });
  mockedEvaluate.mockResolvedValue({ blockers: [], warnings: [], effects: [] });
  prismaMock.courseOwnerTransfer.updateMany.mockResolvedValue({ count: 0 });
});

describe("GET /api/courses/[id]/transfer", () => {
  it("returns pending invite + cooldown for the owner", async () => {
    const pending = {
      id: "tr1",
      toUserId: "t2",
      keepAsCoTeacher: true,
      message: null,
      expiresAt: new Date(),
      createdAt: new Date(),
      to: { email: "t2@x.com", name: "Tara" },
    };
    prismaMock.courseOwnerTransfer.findFirst.mockResolvedValue(pending);
    mockedCooldown.mockResolvedValue({
      blocked: true,
      availableAt: new Date("2026-08-01T00:00:00Z"),
      lastFromUserId: "u-prev",
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.pending).toMatchObject({
      id: "tr1",
      toUserId: "t2",
      keepAsCoTeacher: true,
      message: null,
      to: { email: "t2@x.com", name: "Tara" },
    });
    expect(body.data.cooldown).toEqual({
      blocked: true,
      availableAt: "2026-08-01T00:00:00.000Z",
    });
    expect(mockedRequirePermission).toHaveBeenCalledWith(
      expect.anything(),
      "update",
      "course",
      { courseId: "c1", requireOwner: true },
    );
  });

  it("maps an RBAC denial to 403", async () => {
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });
});

describe("POST /api/courses/[id]/transfer", () => {
  beforeEach(() => {
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      title: "Khóa A",
      ownerId: "u-owner",
      owner: { name: "Owner", email: "o@x.com" },
    });
    mockedResolve.mockResolvedValue(teacherRecipient);
    prismaMock.courseOwnerTransfer.findFirst.mockResolvedValue(null);
    prismaMock.courseOwnerTransfer.create.mockResolvedValue({ id: "tr1" });
  });

  it("creates a PENDING invite and returns 201 with warnings", async () => {
    mockedEvaluate.mockResolvedValue({
      blockers: [],
      warnings: [{ code: "IMAGES_STAY_WITH_OLD_OWNER" }],
      effects: [],
    });

    const res = await POST(
      makeReq({ email: "t2@x.com", keepAsCoTeacher: true, message: "hi" }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.id).toBe("tr1");
    expect(body.data.warnings).toEqual([{ code: "IMAGES_STAY_WITH_OLD_OWNER" }]);
    expect(mockedRateLimit).toHaveBeenCalledWith("c1", {
      name: "course-owner-transfer",
      limit: 5,
      windowSec: 86_400,
    });
    expect(prismaMock.courseOwnerTransfer.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          courseId: "c1",
          fromUserId: "u-owner",
          toUserId: "t2",
          keepAsCoTeacher: true,
        }),
      }),
    );
    expect(mockedNotify).toHaveBeenCalledOnce();
  });

  it("uses the course owner as fromUserId even when an admin acts", async () => {
    mockedRequirePermission.mockResolvedValue({
      user: { id: "admin", email: "a@x.com", role: "admin" },
    } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      title: "Khóa A",
      ownerId: "u-owner",
      owner: { name: "Owner", email: "o@x.com" },
    });

    await POST(makeReq({ email: "t2@x.com", keepAsCoTeacher: false }), params);

    expect(prismaMock.courseOwnerTransfer.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ fromUserId: "u-owner", toUserId: "t2" }),
      }),
    );
  });

  it("returns 400 NOT_TEACHER when the recipient is ineligible", async () => {
    mockedResolve.mockResolvedValue({ ok: false, code: "NOT_TEACHER" });
    const res = await POST(makeReq({ email: "x@x.com", keepAsCoTeacher: true }), params);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("NOT_TEACHER");
  });

  it("returns 400 ALREADY_OWNER when inviting the current owner", async () => {
    mockedResolve.mockResolvedValue({
      ok: true,
      user: { ...teacherRecipient.user, id: "u-owner" },
    });
    const res = await POST(makeReq({ email: "o@x.com", keepAsCoTeacher: true }), params);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("ALREADY_OWNER");
  });

  it("returns 409 ACTIVE_TRANSFER_EXISTS when a PENDING invite remains", async () => {
    prismaMock.courseOwnerTransfer.findFirst.mockResolvedValue({ id: "tr-old" });
    const res = await POST(makeReq({ email: "t2@x.com", keepAsCoTeacher: true }), params);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("ACTIVE_TRANSFER_EXISTS");
  });

  it("returns 409 TRANSFER_COOLDOWN unless handing back to the previous owner", async () => {
    mockedCooldown.mockResolvedValue({
      blocked: true,
      availableAt: new Date("2026-08-01T00:00:00Z"),
      lastFromUserId: "prev-owner",
    });

    const blocked = await POST(makeReq({ email: "t2@x.com", keepAsCoTeacher: true }), params);
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).error).toBe("TRANSFER_COOLDOWN");

    mockedResolve.mockResolvedValue({
      ok: true,
      user: { ...teacherRecipient.user, id: "prev-owner" },
    });
    const allowed = await POST(
      makeReq({ email: "prev@x.com", keepAsCoTeacher: true }),
      params,
    );
    expect(allowed.status).toBe(201);
  });

  it("returns 409 TRANSFER_BLOCKED and does not create a row", async () => {
    mockedEvaluate.mockResolvedValue({
      blockers: [{ code: "PRIVATE_QUOTA", limit: 0, current: 0 }],
      warnings: [],
      effects: [],
    });
    const res = await POST(makeReq({ email: "t2@x.com", keepAsCoTeacher: true }), params);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("TRANSFER_BLOCKED");
    expect(prismaMock.courseOwnerTransfer.create).not.toHaveBeenCalled();
  });

  it("returns 429 when the per-course rate limit is exceeded", async () => {
    mockedRateLimit.mockRejectedValue(new RateLimitError());
    const res = await POST(makeReq({ email: "t2@x.com", keepAsCoTeacher: true }), params);
    expect(res.status).toBe(429);
    expect(prismaMock.courseOwnerTransfer.create).not.toHaveBeenCalled();
  });

  it("still succeeds when the invite email fails", async () => {
    mockedSendEmail.mockRejectedValue(new Error("smtp down"));
    const res = await POST(makeReq({ email: "t2@x.com", keepAsCoTeacher: true }), params);
    expect(res.status).toBe(201);
  });
});

describe("DELETE /api/courses/[id]/transfer", () => {
  it("is idempotent when nothing is pending", async () => {
    prismaMock.courseOwnerTransfer.findFirst.mockResolvedValue(null);
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ cancelled: false });
  });

  it("cancels a pending invite and notifies the recipient", async () => {
    prismaMock.courseOwnerTransfer.findFirst.mockResolvedValue({
      id: "tr1",
      toUserId: "t2",
      course: { title: "Khóa A" },
    });
    prismaMock.courseOwnerTransfer.update.mockResolvedValue({});

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ cancelled: true });
    expect(prismaMock.courseOwnerTransfer.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "tr1" },
        data: expect.objectContaining({ status: "CANCELLED" }),
      }),
    );
    expect(mockedNotify).toHaveBeenCalledOnce();
  });
});
