import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./route";
import { NextRequest } from "next/server";
import { AuthError, requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public readonly status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requireAuth: vi.fn() };
});

vi.mock("@/lib/prisma", () => ({
  prisma: {
    course: { count: vi.fn() },
    class: { count: vi.fn() },
  },
}));

describe("GET /api/account/role-stats", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when not authenticated", async () => {
    vi.mocked(requireAuth).mockRejectedValue(new AuthError(401, "Authentication required"));
    const req = new NextRequest("http://localhost/api/account/role-stats");
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it("returns course and class counts for authenticated user", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      id: "user-123",
      email: "teacher@test.com",
      role: "teacher",
      tier: "free",
      tierExpiresAt: null,
      themePreset: null,
      patternIntensity: null,
      roleChosenAt: new Date(),
    });
    vi.mocked(prisma.course.count).mockResolvedValue(2);
    vi.mocked(prisma.class.count).mockResolvedValue(1);

    const req = new NextRequest("http://localhost/api/account/role-stats");
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: {
        createdCoursesCount: 2,
        classesCount: 1,
      },
    });
    expect(prisma.course.count).toHaveBeenCalledWith({
      where: {
        OR: [
          { ownerId: "user-123" },
          { teachers: { some: { userId: "user-123", status: "ACCEPTED" } } },
        ],
      },
    });
  });
});
