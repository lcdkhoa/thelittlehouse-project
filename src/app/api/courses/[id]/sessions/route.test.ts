import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for /api/courses/[id]/sessions (GET / POST). Auth, course-access,
 * the live_sessions owner-tier gate, and the reminder notification are mocked;
 * zod validation + subscription-core run for real.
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
  return { AuthError, requireAuth: vi.fn(), requirePermission: vi.fn() };
});

vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));
vi.mock("@/lib/course-access", () => ({ getCourseOwner: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ upsertLiveSessionReminder: vi.fn() }));

import { GET, POST } from "./route";
import { AuthError, requireAuth, requirePermission } from "@/lib/auth";
import { requireFeatureForTier } from "@/lib/entitlements";
import { getCourseOwner } from "@/lib/course-access";
import { upsertLiveSessionReminder } from "@/lib/notifications";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedRequireFeatureForTier = vi.mocked(requireFeatureForTier);
const mockedGetCourseOwner = vi.mocked(getCourseOwner);
const mockedReminder = vi.mocked(upsertLiveSessionReminder);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };
const future = new Date(Date.now() + 7 * 86_400_000).toISOString();
const past = new Date(Date.now() - 86_400_000).toISOString();

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/courses/[id]/sessions", () => {
  it("returns sessions with the join URL for the teaching team (owner)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "teacher" } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u1",
      teachers: [],
      enrollments: [],
    });
    prismaMock.liveSession.findMany.mockResolvedValue([
      { id: "s1", url: "https://meet/x", startsAt: new Date(future), durationMinutes: 60 },
    ]);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data[0].url).toBe("https://meet/x");
  });

  it("nulls the URL for an enrolled student outside the join window", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "stud", role: "student" } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "other",
      teachers: [],
      enrollments: [{ id: "e1" }],
    });
    prismaMock.liveSession.findMany.mockResolvedValue([
      { id: "s1", url: "https://meet/x", startsAt: new Date(future), durationMinutes: 60 },
    ]);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data[0].url).toBeNull();
  });

  // D-373: quyền giáo viên đọc theo VAI TRÒ ĐANG HOẠT ĐỘNG, không chỉ theo
  // `ownerId`. Chủ khoá tự chuyển sang `student` phải thấy đúng bề mặt học
  // sinh — nhưng vẫn KHÔNG bị 403, vì tư cách thành viên là chuyện khác với
  // đặc quyền giáo viên.
  it("withholds the join URL from a course owner whose active role is student (D-373)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u1",
      teachers: [],
      enrollments: [],
    });
    prismaMock.liveSession.findMany.mockResolvedValue([
      { id: "s1", url: "https://meet/x", startsAt: new Date(future), durationMinutes: 60 },
    ]);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data[0].url).toBeNull();
  });

  it("withholds the join URL from an accepted co-teacher whose active role is student (D-373)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "co1", role: "student" } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "other",
      teachers: [{ id: "t1" }],
      enrollments: [],
    });
    prismaMock.liveSession.findMany.mockResolvedValue([
      { id: "s1", url: "https://meet/x", startsAt: new Date(future), durationMinutes: 60 },
    ]);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data[0].url).toBeNull();
  });

  it("returns 403 for a non-enrolled non-team user", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "stranger", role: "student" } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "other",
      teachers: [],
      enrollments: [],
    });

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("returns 404 when the course does not exist", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "teacher" } as never);
    prismaMock.course.findUnique.mockResolvedValue(null);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("maps an AuthError (401) from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Unauthorized"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(401);
  });
});

describe("POST /api/courses/[id]/sessions", () => {
  const validBody = {
    title: "Live class",
    url: "https://meet.example.com/x",
    startsAt: future,
    durationMinutes: 60,
  };

  it("creates a session (gate passing) and returns 201", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1", role: "teacher" } } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      title: "Course",
      slug: "course",
      owner: { tier: "ultra", tierExpiresAt: null },
    });
    mockedRequireFeatureForTier.mockResolvedValue(undefined as never);
    prismaMock.liveSession.create.mockResolvedValue({ id: "s1" });
    mockedReminder.mockResolvedValue(undefined as never);

    const res = await POST(makeReq(validBody), params);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data).toEqual({ id: "s1" });
    expect(mockedReminder).toHaveBeenCalledOnce();
  });

  it("gates creation on the owner's tier (live_sessions)", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1", role: "teacher" } } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      title: "Course",
      slug: "course",
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedRequireFeatureForTier.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(makeReq(validBody), params);
    expect(res.status).toBe(403);
    expect(prismaMock.liveSession.create).not.toHaveBeenCalled();
  });

  it("returns 400 when startsAt is in the past", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "admin1", role: "admin" } } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      title: "Course",
      slug: "course",
      owner: { tier: "free", tierExpiresAt: null },
    });

    const res = await POST(makeReq({ ...validBody, startsAt: past }), params);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error).toBe("STARTS_AT_FUTURE");
    expect(prismaMock.liveSession.create).not.toHaveBeenCalled();
  });

  it("returns 400 on a non-https URL (zod validation)", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "admin1", role: "admin" } } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      title: "Course",
      slug: "course",
      owner: { tier: "free", tierExpiresAt: null },
    });

    const res = await POST(makeReq({ ...validBody, url: "http://insecure.com/x" }), params);
    expect(res.status).toBe(400);
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq(validBody), params);
    expect(res.status).toBe(403);
  });

  it("returns 404 when the course does not exist", async () => {
    mockedGetCourseOwner.mockResolvedValue(null as never);
    const res = await POST(makeReq(validBody), params);
    expect(res.status).toBe(404);
  });
});
