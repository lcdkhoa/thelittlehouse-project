import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import QuestionBankPage from "./page";
import { getCurrentUser, type AuthUser } from "@/lib/auth";
import { redirect } from "next/navigation";

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("../components/BankManager", () => ({
  default: () => <div data-testid="bank-manager">Bank Manager</div>,
}));

describe("QuestionBankPage (/teach/questions) — phân quyền tác giả (D-433)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("giáo viên vào được trang ngân hàng câu hỏi", async () => {
    // Co-teacher có role "teacher" trong Better Auth / RBAC (D-213) nên cùng vào được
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

    const jsx = await QuestionBankPage();
    render(jsx);

    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByTestId("bank-manager")).toBeInTheDocument();
  });

  it("quản trị viên vào được trang ngân hàng câu hỏi", async () => {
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

    const jsx = await QuestionBankPage();
    render(jsx);

    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByTestId("bank-manager")).toBeInTheDocument();
  });

  it("học sinh không có quyền tác giả ⇒ chuyển hướng về trang học tập cá nhân (/my-learning)", async () => {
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

    await QuestionBankPage();

    expect(redirect).toHaveBeenCalledWith("/my-learning");
  });

  it("khách chưa đăng nhập ⇒ chuyển hướng về trang chủ (/)", async () => {
    vi.mocked(getCurrentUser).mockResolvedValueOnce(null);

    await QuestionBankPage();

    expect(redirect).toHaveBeenCalledWith("/");
  });
});
