import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import Home from "./page";
import { getCurrentUser, type AuthUser } from "@/lib/auth";
import { redirect } from "next/navigation";

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    course: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
    },
    plan: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
}));

vi.mock("@/lib/landing-stats", () => ({
  getLandingStats: vi.fn().mockResolvedValue({}),
  LANDING_STATS_FALLBACK: {},
  planSeatCap: vi.fn(),
}));

vi.mock("@/components/Landing", () => ({
  default: () => <div data-testid="landing">Marketing Landing</div>,
}));

describe("Home page (/) — chuyển hướng theo vai trò (D-433)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("học sinh (student) được chuyển hướng tới /my-learning", async () => {
    vi.mocked(getCurrentUser).mockResolvedValueOnce({
      id: "u-student",
      role: "student",
      email: "student@test.dev",
      tier: "free",
      tierExpiresAt: null,
      themePreset: null,
      patternIntensity: null,
      roleChosenAt: new Date(),
    } as unknown as AuthUser);

    await Home();

    expect(redirect).toHaveBeenCalledWith("/my-learning");
  });

  it("giáo viên (teacher) được chuyển hướng tới /teach", async () => {
    // Co-teacher có role "teacher" trong Better Auth / RBAC (D-213) nên cùng vào /teach
    vi.mocked(getCurrentUser).mockResolvedValueOnce({
      id: "u-teacher",
      role: "teacher",
      email: "teacher@test.dev",
      tier: "free",
      tierExpiresAt: null,
      themePreset: null,
      patternIntensity: null,
      roleChosenAt: new Date(),
    } as unknown as AuthUser);

    await Home();

    expect(redirect).toHaveBeenCalledWith("/teach");
  });

  it("quản trị viên (admin) được chuyển hướng tới /admin", async () => {
    vi.mocked(getCurrentUser).mockResolvedValueOnce({
      id: "u-admin",
      role: "admin",
      email: "admin@test.dev",
      tier: "ultra",
      tierExpiresAt: null,
      themePreset: null,
      patternIntensity: null,
      roleChosenAt: new Date(),
    } as unknown as AuthUser);

    await Home();

    expect(redirect).toHaveBeenCalledWith("/admin");
  });

  it("người dùng có vai trò lạ hoặc rỗng rơi về /courses (DEFAULT_ROUTE)", async () => {
    vi.mocked(getCurrentUser).mockResolvedValueOnce({
      id: "u-unknown",
      role: "unknown",
      email: "unknown@test.dev",
      tier: "free",
      tierExpiresAt: null,
      themePreset: null,
      patternIntensity: null,
      roleChosenAt: new Date(),
    } as unknown as AuthUser);

    await Home();

    expect(redirect).toHaveBeenCalledWith("/courses");
  });

  it("khách vãng lai (chưa đăng nhập) thấy trang marketing landing", async () => {
    vi.mocked(getCurrentUser).mockResolvedValueOnce(null);

    const jsx = await Home();
    render(jsx);

    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByTestId("landing")).toBeInTheDocument();
  });
});
