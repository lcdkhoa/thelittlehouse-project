import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import LoginPage from "./page";

const useBrand = vi.fn();
vi.mock("@/brands/BrandContext", () => ({ useBrand: () => useBrand() }));

vi.mock("@/components/Auth/LoginForm", () => ({
  default: () => <div data-testid="login-form">login-form</div>,
}));

const brandStub = {
  siteName: "Ngôi Nhà Nhỏ",
  assets: { favicon: "/icon.ico" },
  flags: { socialLogin: true },
};

beforeEach(() => {
  vi.clearAllMocks();
  useBrand.mockReturnValue(brandStub);
});

afterEach(() => {
  window.history.pushState(null, "", "/");
});

describe("LoginPage — footer link mang ?next=", () => {
  it("link Đăng ký mang next khi /login?next=/courses/x/learn?share=t", async () => {
    const nextTarget = "/courses/x/learn?share=t";
    window.history.pushState(null, "", `/login?next=${encodeURIComponent(nextTarget)}`);
    renderWithProviders(<LoginPage />);

    await waitFor(() => {
      const link = screen.getByRole("link", { name: /sign up/i });
      expect(link).toHaveAttribute("href", `/signup?next=${encodeURIComponent(nextTarget)}`);
    });
  });

  it("không có next thì link Đăng ký trỏ về /signup", async () => {
    window.history.pushState(null, "", "/login");
    renderWithProviders(<LoginPage />);

    const link = screen.getByRole("link", { name: /sign up/i });
    expect(link).toHaveAttribute("href", "/signup");
  });

  it("next độc hại (//evil.com) thì link Đăng ký lùi về /signup", async () => {
    window.history.pushState(null, "", "/login?next=%2F%2Fevil.com");
    renderWithProviders(<LoginPage />);

    const link = screen.getByRole("link", { name: /sign up/i });
    expect(link).toHaveAttribute("href", "/signup");
  });
});
