import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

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

vi.mock("@/lib/owner-transfer", () => ({
  evaluateForCourse: vi.fn(),
  acceptOwnerTransfer: vi.fn(),
}));

vi.mock("@/lib/notifications", () => ({
  createTransactionalNotification: vi.fn(),
  createCourseAnnouncement: vi.fn(),
}));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/email/templates", () => ({ ownerTransferResultEmail: vi.fn(() => ({})) }));
vi.mock("@/brands/registry", () => ({ getBrand: vi.fn(() => ({ id: "nha-nho" })) }));

import { POST } from "./respond/route";
import { GET } from "./route";
import { requireAuth } from "@/lib/auth";
import { acceptOwnerTransfer, evaluateForCourse } from "@/lib/owner-transfer";
import { createCourseAnnouncement, createTransactionalNotification } from "@/lib/notifications";
import { logAdminAction } from "@/lib/admin-audit";

const mockedAuth = vi.mocked(requireAuth);
const mockedAccept = vi.mocked(acceptOwnerTransfer);
const mockedEvaluate = vi.mocked(evaluateForCourse);
const mockedAnnounce = vi.mocked(createCourseAnnouncement);
const mockedNotify = vi.mocked(createTransactionalNotification);
const mockedAudit = vi.mocked(logAdminAction);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "tr1" }) };
const invitee = { id: "t2", email: "t2@x.com", role: "teacher" as const };
const stranger = { id: "t9", email: "t9@x.com", role: "teacher" as const };
const admin = { id: "admin", email: "a@x.com", role: "admin" as const };

const pendingRow = {
  id: "tr1",
  status: "PENDING",
  keepAsCoTeacher: true,
  message: "please",
  expiresAt: new Date(Date.now() + 86_400_000),
  toUserId: "t2",
  fromUserId: "u-owner",
  courseId: "c1",
  from: { name: "Owner", email: "o@x.com", brandId: "nha-nho" },
  to: { name: "Tara", email: "t2@x.com" },
  course: {
    id: "c1",
    title: "Khóa A",
    excerpt: null,
    coverImage: null,
  },
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAuth.mockResolvedValue(invitee as never);
  mockedEvaluate.mockResolvedValue({ blockers: [], warnings: [], effects: [] });
});

describe("GET /api/owner-transfers/[id]", () => {
  it("returns 404 to a stranger (does not leak existence)", async () => {
    mockedAuth.mockResolvedValue(stranger as never);
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("lets the invitee read detail + a fresh evaluation", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow);
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
    });
    prismaMock.enrollment.count.mockResolvedValue(4);
    mockedEvaluate.mockResolvedValue({
      blockers: [],
      warnings: [{ code: "IMAGES_STAY_WITH_OLD_OWNER" }],
      effects: ["STUDENTS_NOTIFIED"],
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.status).toBe("PENDING");
    expect(body.data.enrollmentCount).toBe(4);
    expect(body.data.warnings).toEqual([{ code: "IMAGES_STAY_WITH_OLD_OWNER" }]);
    expect(mockedEvaluate).toHaveBeenCalledOnce();
  });

  it("lets an admin read detail but still scopes evaluation to the invitee", async () => {
    mockedAuth.mockResolvedValue(admin as never);
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow);
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      tier: "free",
      tierExpiresAt: null,
      themePreset: null,
    });
    prismaMock.enrollment.count.mockResolvedValue(0);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedEvaluate).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ id: "t2" }),
      true,
    );
  });

  it("surfaces EXPIRED when the pending invite is past expiresAt", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue({
      ...pendingRow,
      expiresAt: new Date(Date.now() - 1000),
    });
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t2",
      tier: null,
      tierExpiresAt: null,
      themePreset: null,
    });
    prismaMock.enrollment.count.mockResolvedValue(0);

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(body.data.status).toBe("EXPIRED");
    expect(mockedEvaluate).not.toHaveBeenCalled();
  });
});

describe("POST /api/owner-transfers/[id]/respond", () => {
  beforeEach(() => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue(pendingRow);
  });

  it("returns 404 when a non-invitee (including admin) tries to respond", async () => {
    mockedAuth.mockResolvedValue(admin as never);
    const res = await POST(makeReq({ action: "accept" }), params);
    expect(res.status).toBe(404);
    expect(mockedAccept).not.toHaveBeenCalled();
  });

  it("returns 400 ALREADY_RESPONDED when status is not PENDING", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue({
      ...pendingRow,
      status: "DECLINED",
    });
    const res = await POST(makeReq({ action: "decline" }), params);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("ALREADY_RESPONDED");
  });

  it("flips EXPIRED outside any accept path and returns 400", async () => {
    prismaMock.courseOwnerTransfer.findUnique.mockResolvedValue({
      ...pendingRow,
      expiresAt: new Date(Date.now() - 1000),
    });
    prismaMock.courseOwnerTransfer.update.mockResolvedValue({});

    const res = await POST(makeReq({ action: "accept" }), params);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("EXPIRED");
    expect(prismaMock.courseOwnerTransfer.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: "EXPIRED" },
      }),
    );
    expect(mockedAccept).not.toHaveBeenCalled();
  });

  it("declines, notifies the previous owner, and audits the decline", async () => {
    prismaMock.courseOwnerTransfer.update.mockResolvedValue({});
    const res = await POST(makeReq({ action: "decline" }), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ status: "DECLINED" });
    expect(mockedNotify).toHaveBeenCalledOnce();
    expect(mockedAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "course.transfer.decline",
        resource: "course",
        targetId: "c1",
      }),
    );
    expect(mockedAccept).not.toHaveBeenCalled();
  });

  it("accepts via acceptOwnerTransfer and announces students when effect says so", async () => {
    mockedAccept.mockResolvedValue({
      ok: true,
      courseId: "c1",
      courseTitle: "Khóa A",
      fromUserId: "u-owner",
      toUserId: "t2",
      keepAsCoTeacher: true,
      evaluation: {
        blockers: [],
        warnings: [],
        effects: ["STUDENTS_NOTIFIED"],
      },
      visibility: "PUBLIC",
      enrollmentCount: 3,
    });

    const res = await POST(makeReq({ action: "accept" }), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ status: "ACCEPTED", courseId: "c1" });
    expect(mockedAccept).toHaveBeenCalledWith("tr1", { id: "t2", email: "t2@x.com" });
    expect(mockedAnnounce).toHaveBeenCalledOnce();
  });

  it("maps accept failure codes from acceptOwnerTransfer", async () => {
    mockedAccept.mockResolvedValue({
      ok: false,
      status: 409,
      code: "TRANSFER_BLOCKED",
      blockers: [{ code: "STORAGE_QUOTA", limit: 1, current: 2 }],
    });
    const res = await POST(makeReq({ action: "accept" }), params);
    const body = await res.json();
    expect(res.status).toBe(409);
    expect(body.error).toBe("TRANSFER_BLOCKED");
  });

  it("maps OWNER_CHANGED from acceptOwnerTransfer", async () => {
    mockedAccept.mockResolvedValue({
      ok: false,
      status: 409,
      code: "OWNER_CHANGED",
    });
    const res = await POST(makeReq({ action: "accept" }), params);
    const body = await res.json();
    expect(res.status).toBe(409);
    expect(body.error).toBe("OWNER_CHANGED");
  });
});
