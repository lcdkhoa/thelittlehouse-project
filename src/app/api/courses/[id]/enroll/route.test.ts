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
  return {
    AuthError,
    requireAuth: vi.fn(),
    requirePermission: vi.fn(),
    assertLearner: vi.fn(),
  };
});

vi.mock("@/lib/course-access", () => ({ getCourseViewAccess: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ getLimitForTier: vi.fn() }));
vi.mock("@/lib/cert-service", () => ({ isCourseComplete: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));
vi.mock("@/lib/subscription-core", () => ({ effectiveTier: vi.fn(() => "free") }));
// Account-level active-student gate (D-272), added to this route after these
// tests were written. Stubbed here so the PER-COURSE cap is what the older
// tests exercise: the real `countActiveStudents` queries `lessonProgress
// .findMany`, which the bare prisma mock resolves to `undefined` → `.length`
// threw → every first-time-enrol case 500'd. Defaults put the account well
// under its cap; the gate itself has its own describe block below (the metering
// functions are unit-tested in src/lib/usage-metering.test.ts).
vi.mock("@/lib/usage-metering", () => ({
  countActiveStudents: vi.fn(async () => 0),
  claimActiveStudentWarning: vi.fn(async () => null),
}));
// Lớp OPEN của khóa (epic Class/Cohort pha 1). Mọi ghi danh tự do phải mang
// classId của nó — cột này NOT NULL sau migration contract.
vi.mock("@/lib/class-service", () => ({ getOrCreateOpenClass: vi.fn(async () => "cls-open") }));

import { DELETE, POST } from "./route";
import { AuthError, assertLearner, requireAuth, requirePermission } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { getLimitForTier } from "@/lib/entitlements";
import { isCourseComplete } from "@/lib/cert-service";
import { createTransactionalNotification } from "@/lib/notifications";
import { claimActiveStudentWarning, countActiveStudents } from "@/lib/usage-metering";
import { getOrCreateOpenClass } from "@/lib/class-service";
import { effectiveTier } from "@/lib/subscription-core";
import { FEATURES } from "@/configs/features";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedGetAccess = vi.mocked(getCourseViewAccess);
const mockedGetLimitForTier = vi.mocked(getLimitForTier);
const mockedIsCourseComplete = vi.mocked(isCourseComplete);
const mockedNotify = vi.mocked(createTransactionalNotification);
const mockedCountActive = vi.mocked(countActiveStudents);
const mockedClaimWarning = vi.mocked(claimActiveStudentWarning);
const mockedEffectiveTier = vi.mocked(effectiveTier);

const student = { id: "u-student", role: "student", email: "s@x.com" };

function makeReq(url = "http://test/api/courses/c1/enroll"): NextRequest {
  return { headers: new Headers(), url, json: async () => ({}) } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/courses/[id]/enroll", () => {
  it("enrolls a first-time student under the class cap and returns 201", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue(null); // not already enrolled
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-owner",
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedGetLimitForTier.mockResolvedValue(50);
    prismaMock.enrollment.count.mockResolvedValue(0);
    prismaMock.enrollment.create.mockResolvedValue({ id: "e1", courseId: "c1" });

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body).toEqual({ success: true, data: { id: "e1", courseId: "c1" } });
    expect(prismaMock.enrollment.create).toHaveBeenCalledOnce();
  });

  it("returns 403 when the course owner's class has reached capacity", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue(null);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-owner",
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedGetLimitForTier.mockResolvedValue(2);
    prismaMock.enrollment.count.mockResolvedValue(2); // count >= limit

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.success).toBe(false);
    expect(prismaMock.enrollment.create).not.toHaveBeenCalled();
  });

  it("upserts idempotently for the owner (no cap gate)", async () => {
    const owner = { id: "u-owner", role: "teacher", email: "o@x.com" };
    mockedRequireAuth.mockResolvedValue(owner as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue(null);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-owner",
      owner: { tier: "free", tierExpiresAt: null },
    });
    prismaMock.enrollment.upsert.mockResolvedValue({ id: "e2", courseId: "c1" });

    const res = await POST(makeReq(), params);
    expect(res.status).toBe(201);
    expect(prismaMock.enrollment.upsert).toHaveBeenCalledOnce();
    expect(mockedGetLimitForTier).not.toHaveBeenCalled();
    expect(mockedCountActive).not.toHaveBeenCalled();
  });

  it("gán học viên tự do vào lớp OPEN của khóa (student, đường có trần sĩ số)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue(null);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-owner",
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedGetLimitForTier.mockResolvedValue(50);
    prismaMock.enrollment.count.mockResolvedValue(0);
    prismaMock.enrollment.create.mockResolvedValue({ id: "e1", courseId: "c1" });

    await POST(makeReq(), params);

    expect(prismaMock.enrollment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ classId: "cls-open", classJoinedAt: expect.any(Date) }),
      }),
    );
  });

  it("gán lớp OPEN cả trên đường upsert (owner / admin / ghi danh lại)", async () => {
    const owner = { id: "u-owner", role: "teacher", email: "o@x.com" };
    mockedRequireAuth.mockResolvedValue(owner as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue(null);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-owner",
      owner: { tier: "free", tierExpiresAt: null },
    });
    prismaMock.enrollment.upsert.mockResolvedValue({ id: "e2", courseId: "c1" });

    await POST(makeReq(), params);

    expect(prismaMock.enrollment.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ classId: "cls-open", classJoinedAt: expect.any(Date) }),
      }),
    );
  });

  it("ghi danh lại KHÔNG đá học viên ra khỏi lớp đang học (update rỗng)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e-cu" }); // đã ghi danh
    prismaMock.enrollment.upsert.mockResolvedValue({ id: "e-cu", courseId: "c1" });

    await POST(makeReq(), params);

    expect(prismaMock.enrollment.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: {} }),
    );
  });

  it("giải quyết lớp OPEN TRƯỚC khi vào transaction Serializable", async () => {
    // getOrCreateOpenClass tự mở transaction; gọi lồng bên trong sẽ không chạy.
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue(null);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-owner",
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedGetLimitForTier.mockResolvedValue(50);
    prismaMock.enrollment.count.mockResolvedValue(0);

    const order: string[] = [];
    vi.mocked(getOrCreateOpenClass).mockImplementationOnce(async () => {
      order.push("open-class");
      return "cls-open";
    });
    prismaMock.$transaction.mockImplementationOnce(async (fn: (c: unknown) => unknown) => {
      order.push("txn");
      return fn(prismaMock);
    });
    prismaMock.enrollment.create.mockResolvedValue({ id: "e1", courseId: "c1" });

    await POST(makeReq(), params);

    expect(order).toEqual(["open-class", "txn"]);
  });

  it("returns 404 when the viewer cannot see the course", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue(null as never);

    const res = await POST(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("maps an AuthError from requireAuth to 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(401);
    expect(body).toEqual({ success: false, error: "Authentication required" });
  });

  it("denies a teacher (assertLearner → 403)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    mockedAssertLearner.mockImplementationOnce(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });

    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("re-enrolls idempotently when already enrolled (skips the cap gate)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e-existing" }); // already enrolled
    prismaMock.enrollment.upsert.mockResolvedValue({ id: "e-existing", courseId: "c1" });

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.id).toBe("e-existing");
    expect(prismaMock.course.findUnique).not.toHaveBeenCalled();
    expect(mockedGetLimitForTier).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.upsert).toHaveBeenCalledOnce();
  });

  it("lets an admin enroll into someone else's course without the cap gate", async () => {
    const admin = { id: "u-admin", role: "admin", email: "a@x.com" };
    mockedRequireAuth.mockResolvedValue(admin as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue(null); // first time
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-owner",
      owner: { tier: "free", tierExpiresAt: null },
    });
    prismaMock.enrollment.upsert.mockResolvedValue({ id: "e-admin", courseId: "c1" });

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(201);
    expect(mockedGetLimitForTier).not.toHaveBeenCalled();
    expect(mockedCountActive).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.upsert).toHaveBeenCalledOnce();
  });
});

// ── Account-level active-student cap (D-272) ─────────────────────────────────
// The pricing axis: distinct students active across ALL of the owner's courses
// in the last 30 days. Resolved on the COURSE OWNER's tier, never the actor's
// (D-203) — the student can't fix the teacher's plan, so it's a plain 403, not
// an upsell. Runs BEFORE the per-course transaction.
describe("POST /api/courses/[id]/enroll — account-level student cap", () => {
  /** A free owner allows 15 active students; a premium owner 100. */
  function tieredLimits() {
    mockedGetLimitForTier.mockImplementation(async (tier: string, key: string) => {
      if (key === FEATURES.MAX_ACTIVE_STUDENTS) return tier === "premium" ? 100 : 15;
      return 50; // generous per-course cap, so only the account gate can bite
    });
  }

  function firstTimeStudentOn(ownerTier: string, tierExpiresAt: Date | null = null) {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue(null);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-owner",
      owner: { tier: ownerTier, tierExpiresAt },
    });
    prismaMock.enrollment.count.mockResolvedValue(0);
    prismaMock.enrollment.create.mockResolvedValue({ id: "e1", courseId: "c1" });
    tieredLimits();
  }

  it("refuses a new student once the owner's account is full", async () => {
    firstTimeStudentOn("free");
    mockedCountActive.mockResolvedValue(15); // at the free allowance

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.success).toBe(false);
    expect(prismaMock.enrollment.create).not.toHaveBeenCalled();
    // Rejected without opening the Serializable per-course transaction.
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("admits the student while the owner still has room", async () => {
    firstTimeStudentOn("free");
    mockedCountActive.mockResolvedValue(14);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(201);
    expect(prismaMock.enrollment.create).toHaveBeenCalledOnce();
  });

  // Same actor, same headcount — only the OWNER's plan differs. This is the
  // actor-vs-owner rule: were the gate read off the student's own tier, both
  // cases would answer alike.
  it("is resolved on the owner's tier, not the enrolling student's", async () => {
    firstTimeStudentOn("premium", new Date("2099-01-01"));
    mockedEffectiveTier.mockReturnValueOnce("premium");
    mockedCountActive.mockResolvedValue(50);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(201);
    expect(mockedCountActive).toHaveBeenCalledWith("u-owner");
  });

  // An expired paid tier buys no headroom.
  it("falls back to the free allowance when the owner's plan has lapsed", async () => {
    firstTimeStudentOn("premium", new Date("2020-01-01"));
    mockedEffectiveTier.mockReturnValueOnce("free");
    mockedCountActive.mockResolvedValue(50);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(403);
    expect(prismaMock.enrollment.create).not.toHaveBeenCalled();
  });

  it("warns the OWNER — not the enrolling student — when a threshold is crossed", async () => {
    firstTimeStudentOn("free");
    mockedCountActive.mockResolvedValue(12);
    mockedClaimWarning.mockResolvedValue(80);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(201);
    expect(mockedNotify).toHaveBeenCalledOnce();
    const notification = mockedNotify.mock.calls[0][0];
    expect(notification.userId).toBe("u-owner");
    expect(notification.ctaUrl).toBe("/teach/usage");
    expect(notification.body).toContain("12/15");
  });

  it("sends nothing when no new threshold was crossed", async () => {
    firstTimeStudentOn("free");
    mockedCountActive.mockResolvedValue(3);
    mockedClaimWarning.mockResolvedValue(null);

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(201);
    expect(mockedNotify).not.toHaveBeenCalled();
  });

  // Best-effort: a failed warning must never cost a student their place.
  it("still enrolls when the warning path throws", async () => {
    firstTimeStudentOn("free");
    mockedCountActive.mockResolvedValue(12);
    mockedClaimWarning.mockRejectedValue(new Error("usage row locked"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(201);
    expect(prismaMock.enrollment.create).toHaveBeenCalledOnce();
  });
});

describe("DELETE /api/courses/[id]/enroll", () => {
  it("self-unenrolls a learner who has not completed the course", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    mockedIsCourseComplete.mockResolvedValue(false);
    prismaMock.enrollment.delete.mockResolvedValue({ id: "e1" });
    prismaMock.course.findUnique.mockResolvedValue({
      title: "C",
      ownerId: "u-owner",
      teachers: [],
    });
    prismaMock.user.findUnique.mockResolvedValue({ name: "Stu" });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { removed: true } });
    expect(prismaMock.enrollment.delete).toHaveBeenCalledOnce();
  });

  it("refuses (409) to unenroll from a completed course", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue({ revoked: false });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(409);
    expect(prismaMock.enrollment.delete).not.toHaveBeenCalled();
  });

  it("lets staff remove another learner (requirePermission gate)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.course.findUnique.mockResolvedValue({ title: "C" });

    const res = await DELETE(makeReq("http://test/api/courses/c1/enroll?userId=u-victim"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { removed: true } });
    expect(mockedRequirePermission).toHaveBeenCalledOnce();
  });

  it("maps staff-removal RBAC denial to 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await DELETE(makeReq("http://test/api/courses/c1/enroll?userId=u-victim"), params);
    expect(res.status).toBe(403);
  });

  it("treats ?userId=<self> as a normal self-unenroll, not staff removal", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    mockedIsCourseComplete.mockResolvedValue(false);
    prismaMock.enrollment.delete.mockResolvedValue({ id: "e1" });
    prismaMock.course.findUnique.mockResolvedValue({ title: "C", ownerId: null, teachers: [] });
    prismaMock.user.findUnique.mockResolvedValue({ name: "Stu" });

    const res = await DELETE(
      makeReq(`http://test/api/courses/c1/enroll?userId=${student.id}`),
      params,
    );

    expect(res.status).toBe(200);
    expect(mockedRequirePermission).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.delete).toHaveBeenCalledOnce();
  });

  it("returns removed:false for staff removal when the learner wasn't enrolled", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 0 });

    const res = await DELETE(makeReq("http://test/api/courses/c1/enroll?userId=u-victim"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { removed: false } });
    expect(mockedNotify).not.toHaveBeenCalled();
  });

  it("staff removal skips the notification when the course is gone", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.course.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq("http://test/api/courses/c1/enroll?userId=u-victim"), params);

    expect(res.status).toBe(200);
    expect(mockedNotify).not.toHaveBeenCalled();
  });

  it("staff removal still succeeds when the student notification throws (best-effort)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.course.findUnique.mockResolvedValue({ title: "C" });
    mockedNotify.mockRejectedValueOnce(new Error("notify failed"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await DELETE(makeReq("http://test/api/courses/c1/enroll?userId=u-victim"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { removed: true } });
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("returns removed:false for self-unenroll when there was no enrollment", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { removed: false } });
    expect(prismaMock.enrollment.delete).not.toHaveBeenCalled();
  });

  it("does not block unenroll on a revoked certificate (falls through to isCourseComplete)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue({ revoked: true });
    mockedIsCourseComplete.mockResolvedValue(false);
    prismaMock.enrollment.delete.mockResolvedValue({ id: "e1" });
    prismaMock.course.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
    expect(prismaMock.enrollment.delete).toHaveBeenCalledOnce();
  });

  it("refuses (409) when isCourseComplete is true even with no certificate row", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    mockedIsCourseComplete.mockResolvedValue(true);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(409);
    expect(prismaMock.enrollment.delete).not.toHaveBeenCalled();
  });

  it("skips the teacher-team notification when the course is gone", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    mockedIsCourseComplete.mockResolvedValue(false);
    prismaMock.enrollment.delete.mockResolvedValue({ id: "e1" });
    prismaMock.course.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
    expect(mockedNotify).not.toHaveBeenCalled();
  });

  it("self-unenroll still succeeds when the teacher-team notification throws (best-effort)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    mockedIsCourseComplete.mockResolvedValue(false);
    prismaMock.enrollment.delete.mockResolvedValue({ id: "e1" });
    prismaMock.course.findUnique.mockResolvedValue({
      title: "C",
      ownerId: "u-owner",
      teachers: [{ userId: "u-coteacher" }],
    });
    prismaMock.user.findUnique.mockResolvedValue({ name: null });
    mockedNotify.mockRejectedValue(new Error("notify failed"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { removed: true } });
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });
});
