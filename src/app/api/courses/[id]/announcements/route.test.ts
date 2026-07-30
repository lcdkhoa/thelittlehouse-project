import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for /api/courses/[id]/announcements (GET / POST). Auth, course-access,
 * notifications, email, rate-limit, and the announcement_email owner-tier gate
 * are mocked; zod validation + subscription-core run for real.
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
  return { AuthError, requirePermission: vi.fn() };
});

vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));
vi.mock("@/lib/course-access", () => ({ getCourseOwner: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/notifications", () => ({
  createCourseAnnouncement: vi.fn(),
  listCourseAnnouncements: vi.fn(),
}));
vi.mock("@/lib/class-roster", () => ({
  getClassMemberIds: vi.fn(),
  listClasses: vi.fn(),
  resolveClassForCourse: vi.fn(),
}));
// Keep the real RateLimitError (handleApiError instanceof-maps it) but stub the
// enforcement so tests don't touch Upstash.
vi.mock("@/lib/rate-limit", async (orig) => ({
  ...(await orig<typeof import("@/lib/rate-limit")>()),
  enforceRateLimit: vi.fn(),
}));

import { GET, POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { getClassMemberIds, listClasses, resolveClassForCourse } from "@/lib/class-roster";
import { requireFeatureForTier } from "@/lib/entitlements";
import { getCourseOwner } from "@/lib/course-access";
import { sendEmail } from "@/lib/email";
import { createCourseAnnouncement, listCourseAnnouncements } from "@/lib/notifications";
import { enforceRateLimit } from "@/lib/rate-limit";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedRequireFeatureForTier = vi.mocked(requireFeatureForTier);
const mockedGetCourseOwner = vi.mocked(getCourseOwner);
const mockedSendEmail = vi.mocked(sendEmail);
const mockedCreate = vi.mocked(createCourseAnnouncement);
const mockedList = vi.mocked(listCourseAnnouncements);
const mockedRateLimit = vi.mocked(enforceRateLimit);
const mockedListClasses = vi.mocked(listClasses);
const mockedResolveClass = vi.mocked(resolveClassForCourse);
const mockedGetClassMemberIds = vi.mocked(getClassMemberIds);

function makeReq(body?: unknown, search = ""): NextRequest {
  return {
    headers: new Headers(),
    json: async () => body,
    nextUrl: { searchParams: new URLSearchParams(search) },
  } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRateLimit.mockResolvedValue(undefined as never);
  mockedResolveClass.mockResolvedValue({
    id: "cls1",
    kind: "MANAGED",
    status: "ACTIVE",
    title: "A",
    note: null,
    anchor: "CLASS_START",
    startsAt: null,
    endsAt: null,
    seatCount: 0,
  });
  mockedListClasses.mockResolvedValue([
    {
      id: "cls1",
      kind: "MANAGED",
      status: "ACTIVE",
      title: "A",
      note: null,
      anchor: "CLASS_START",
      startsAt: null,
      endsAt: null,
      seatCount: 0,
    },
  ]);
  mockedGetClassMemberIds.mockResolvedValue(["u1"]);
});

describe("GET /api/courses/[id]/announcements", () => {
  it("returns history + canAnnounce + classes for the teaching team", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1", role: "teacher" } } as never);
    mockedList.mockResolvedValue([{ id: "n1" }] as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.items).toEqual([{ id: "n1" }]);
    expect(body.data.canAnnounce).toBe(true);
    expect(body.data.classes).toHaveLength(1);
  });

  it("khóa không có lớp MANAGED ⇒ canAnnounce: false (S6a)", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1", role: "teacher" } } as never);
    mockedList.mockResolvedValue([]);
    mockedListClasses.mockResolvedValue([
      {
        id: "open1",
        kind: "OPEN",
        status: "ACTIVE",
        title: null,
        note: null,
        anchor: "CLASS_START",
        startsAt: null,
        endsAt: null,
        seatCount: 0,
      },
    ]);

    const res = await GET(makeReq(), params);
    expect((await res.json()).data.canAnnounce).toBe(false);
  });

  it("maps an AuthError to 403", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("returns 404 when the course does not exist", async () => {
    mockedGetCourseOwner.mockResolvedValue(null as never);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("classId của khóa khác trên ?class= ⇒ 404 (S4)", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1", role: "teacher" } } as never);
    mockedResolveClass.mockResolvedValue(null);

    const res = await GET(makeReq(undefined, "class=cls-other"), params);
    expect(res.status).toBe(404);
  });
});

describe("POST /api/courses/[id]/announcements", () => {
  it("creates an announcement without email and returns 201", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1", role: "teacher" } } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      title: "Course",
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedCreate.mockResolvedValue("nid" as never);

    const res = await POST(makeReq({ title: "Hi", body: "Body", classId: "cls1" }), params);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data).toEqual({ id: "nid" });
    expect(mockedCreate).toHaveBeenCalledWith(expect.objectContaining({ classId: "cls1" }));
    expect(mockedRequireFeatureForTier).not.toHaveBeenCalled();
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("classId thiếu ⇒ 400", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1", role: "teacher" } } as never);
    expect((await POST(makeReq({ title: "Hi", body: "Body" }), params)).status).toBe(400);
  });

  it("classId của khóa khác ⇒ 404 (S4)", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1", role: "teacher" } } as never);
    mockedResolveClass.mockResolvedValue(null);
    expect(
      (await POST(makeReq({ title: "Hi", body: "Body", classId: "cls-x" }), params)).status,
    ).toBe(404);
  });

  it("gates emailing students on the owner's tier (announcement_email)", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1", role: "teacher" } } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      title: "Course",
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedRequireFeatureForTier.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(
      makeReq({ title: "Hi", body: "Body", classId: "cls1", sendEmail: true }),
      params,
    );

    expect(res.status).toBe(403);
    expect(mockedRequireFeatureForTier).toHaveBeenCalledOnce();
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("lets an admin bypass the email gate and fans out emails to class members", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "admin1", role: "admin" } } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      title: "Course",
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedCreate.mockResolvedValue("nid" as never);
    mockedGetClassMemberIds.mockResolvedValue(["u1"]);
    prismaMock.user.findMany.mockResolvedValue([{ email: "a@b.co" }]);
    mockedSendEmail.mockResolvedValue(undefined as never);

    const res = await POST(
      makeReq({ title: "Hi", body: "Body", classId: "cls1", sendEmail: true }),
      params,
    );

    expect(res.status).toBe(201);
    expect(mockedRequireFeatureForTier).not.toHaveBeenCalled();
    expect(mockedSendEmail).toHaveBeenCalledOnce();
    expect(prismaMock.enrollment.findMany).not.toHaveBeenCalled();
  });

  it("returns 400 on an empty title (zod validation)", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1", role: "teacher" } } as never);

    const res = await POST(makeReq({ title: "", body: "Body", classId: "cls1" }), params);
    expect(res.status).toBe(400);
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("maps an AuthError to 403", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq({ title: "Hi", body: "Body", classId: "cls1" }), params);
    expect(res.status).toBe(403);
  });
});
