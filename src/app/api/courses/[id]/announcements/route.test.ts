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
// Keep the real RateLimitError (handleApiError instanceof-maps it) but stub the
// enforcement so tests don't touch Upstash.
vi.mock("@/lib/rate-limit", async (orig) => ({
  ...(await orig<typeof import("@/lib/rate-limit")>()),
  enforceRateLimit: vi.fn(),
}));

import { GET, POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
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

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRateLimit.mockResolvedValue(undefined as never);
});

describe("GET /api/courses/[id]/announcements", () => {
  it("returns the sent-announcement history for the teaching team", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1", role: "teacher" } } as never);
    mockedList.mockResolvedValue([{ id: "n1" }] as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual([{ id: "n1" }]);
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

    const res = await POST(makeReq({ title: "Hi", body: "Body" }), params);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data).toEqual({ id: "nid" });
    expect(mockedRequireFeatureForTier).not.toHaveBeenCalled();
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("gates emailing students on the owner's tier (announcement_email)", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1", role: "teacher" } } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      title: "Course",
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedRequireFeatureForTier.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(makeReq({ title: "Hi", body: "Body", sendEmail: true }), params);

    expect(res.status).toBe(403);
    expect(mockedRequireFeatureForTier).toHaveBeenCalledOnce();
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("lets an admin bypass the email gate and fans out emails", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "admin1", role: "admin" } } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      title: "Course",
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedCreate.mockResolvedValue("nid" as never);
    prismaMock.enrollment.findMany.mockResolvedValue([{ user: { email: "a@b.co" } }]);
    mockedSendEmail.mockResolvedValue(undefined as never);

    const res = await POST(makeReq({ title: "Hi", body: "Body", sendEmail: true }), params);

    expect(res.status).toBe(201);
    expect(mockedRequireFeatureForTier).not.toHaveBeenCalled();
    expect(mockedSendEmail).toHaveBeenCalledOnce();
  });

  it("returns 400 on an empty title (zod validation)", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1", role: "teacher" } } as never);

    const res = await POST(makeReq({ title: "", body: "Body" }), params);
    expect(res.status).toBe(400);
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("maps an AuthError to 403", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u1" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq({ title: "Hi", body: "Body" }), params);
    expect(res.status).toBe(403);
  });
});
