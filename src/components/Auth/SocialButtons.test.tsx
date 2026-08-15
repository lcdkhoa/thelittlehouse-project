import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import SocialButtons from "./SocialButtons";

/** Nút đăng nhập Google — chỉ render khi cờ public được bật. Microsoft đã gỡ hẳn (D-326). */

const social = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signIn: { social } } }));

const G = "NEXT_PUBLIC_AUTH_GOOGLE";
const M = "NEXT_PUBLIC_AUTH_MICROSOFT";

beforeEach(() => {
  social.mockClear();
  delete process.env[G];
  delete process.env[M];
});
afterEach(() => {
  delete process.env[G];
  delete process.env[M];
});

describe("SocialButtons", () => {
  it("renders nothing when Google is not enabled", () => {
    const { container } = renderWithProviders(<SocialButtons />, { locale: "en" });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the Google button when the flag is on", () => {
    process.env[G] = "true";
    renderWithProviders(<SocialButtons />, { locale: "en" });
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
  });

  it("người dùng MỚI qua Google được đá thẳng sang cổng chọn vai trò", async () => {
    process.env[G] = "true";
    renderWithProviders(<SocialButtons />, { locale: "en" });

    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

    expect(social).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "google",
        callbackURL: "/courses",
        newUserCallbackURL: "/onboarding/role",
        errorCallbackURL: "/login",
      }),
    );
  });

  it("không còn nút Microsoft dù cờ env có bật", () => {
    process.env[G] = "false";
    process.env[M] = "true";
    const { container } = renderWithProviders(<SocialButtons />, { locale: "en" });
    expect(container).toBeEmptyDOMElement();
  });

  it("đang chuyển hướng thì khoá nút lại — bấm hai lần là hai vòng OAuth", async () => {
    process.env[G] = "true";
    let resolve!: () => void;
    social.mockImplementationOnce(() => new Promise<void>((r) => (resolve = r)));
    renderWithProviders(<SocialButtons />, { locale: "en" });

    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(screen.getByRole("button", { name: "Redirecting…" })).toBeDisabled();
    resolve();
  });

  it("respects the disabled prop", () => {
    process.env[G] = "true";
    renderWithProviders(<SocialButtons disabled />, { locale: "en" });
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeDisabled();
  });
  // D-347/D5: the Google button swapped to "Redirecting…" with no spinner —
  // and an OAuth redirect is exactly when a user is left staring at the screen.
  it("spins beside the Redirecting… label while the redirect is being set up", async () => {
    process.env[G] = "true";
    let release!: () => void;
    social.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve(undefined);
        }),
    );
    renderWithProviders(<SocialButtons />, { locale: "en" });
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

    const btn = await screen.findByRole("button", { name: /Redirecting/ });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(btn).toBeDisabled();
    release();
  });
});

describe("SocialButtons — cổng trước khi chuyển hướng (D-389)", () => {
  beforeEach(() => {
    process.env[G] = "true";
  });

  it("không đi đâu cả khi cổng trả false", async () => {
    // Trang /signup dùng cổng này để bắt tick điều khoản. Không có nó thì nút
    // Google là đường vòng qua ô tick — tạo được tài khoản mà chưa đồng ý gì.
    const gate = vi.fn(() => false);
    renderWithProviders(<SocialButtons beforeStart={gate} />, { locale: "en" });
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(gate).toHaveBeenCalledTimes(1);
    expect(social).not.toHaveBeenCalled();
  });

  it("đi tiếp khi cổng trả true", async () => {
    const gate = vi.fn(() => true);
    renderWithProviders(<SocialButtons beforeStart={gate} />, { locale: "en" });
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(social).toHaveBeenCalledTimes(1);
  });

  it("KHÔNG khoá nút — nút mờ không nói được vì sao (D-317)", () => {
    renderWithProviders(<SocialButtons beforeStart={() => false} />, { locale: "en" });
    expect(screen.getByRole("button", { name: "Continue with Google" })).not.toBeDisabled();
  });

  it("không có cổng thì hành vi cũ giữ nguyên — trang /login không đổi", () => {
    renderWithProviders(<SocialButtons />, { locale: "en" });
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(social).toHaveBeenCalledTimes(1);
  });
});

describe("SocialButtons — dòng nhắc điều khoản (D-389)", () => {
  beforeEach(() => {
    process.env[G] = "true";
  });

  it("hiện khi được bật — đăng nhập Google cũng TẠO tài khoản mới", () => {
    renderWithProviders(<SocialButtons consentNotice />, { locale: "en" });
    expect(
      screen.getByText(/By continuing you agree to the Terms of service/i),
    ).toBeInTheDocument();
  });

  it("mặc định tắt — trang /signup đã có ô tick, hai câu cùng nghĩa làm loãng", () => {
    renderWithProviders(<SocialButtons />, { locale: "en" });
    expect(screen.queryByText(/By continuing you agree/i)).not.toBeInTheDocument();
  });
});
