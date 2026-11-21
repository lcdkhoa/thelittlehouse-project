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
        callbackURL: "/",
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
    // Cổng generic của bên gọi: trả false thì không rời trang. Trang /signup
    // không còn dùng nó sau R-04 (tick điều khoản chuyển sang /onboarding/role).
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

describe("SocialButtons — giữ ?next= của link chia sẻ (bug 2026-08-16)", () => {
  const SHARE = "/courses/he-tieu-hoa/learn?share=839959b1319bdd18c9";

  /** jsdom cho `window === globalThis`, nên stub `location` là đủ. */
  function withSearch(search: string) {
    vi.stubGlobal("location", { ...window.location, search });
  }

  beforeEach(() => {
    process.env[G] = "true";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function clickGoogle() {
    renderWithProviders(<SocialButtons />, { locale: "en" });
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
  }

  it("đưa next vào callbackURL cho người dùng CŨ", () => {
    withSearch(`?next=${encodeURIComponent(SHARE)}`);
    clickGoogle();
    expect(social).toHaveBeenCalledWith(expect.objectContaining({ callbackURL: SHARE }));
  });

  it("đưa next vào newUserCallbackURL cho người dùng MỚI", () => {
    withSearch(`?next=${encodeURIComponent(SHARE)}`);
    clickGoogle();
    expect(social).toHaveBeenCalledWith(
      expect.objectContaining({
        newUserCallbackURL: `/onboarding/role?next=${encodeURIComponent(SHARE)}`,
      }),
    );
  });

  it("lùi về / khi không có next (F3)", () => {
    withSearch("");
    clickGoogle();
    expect(social).toHaveBeenCalledWith(
      expect.objectContaining({ callbackURL: "/", newUserCallbackURL: "/onboarding/role" }),
    );
  });

  // better-auth từ chối "#" trong callbackURL tương đối (trusted-origins.mjs:15)
  // và NÉM FORBIDDEN ⇒ nút chết hẳn, không phải chỉ đi sai chỗ.
  it("lùi về / khi next chứa ký tự better-auth từ chối (F3)", () => {
    withSearch("?next=%2Fcourses%2Fx%23frag");
    clickGoogle();
    expect(social).toHaveBeenCalledWith(expect.objectContaining({ callbackURL: "/" }));
  });

  it("lùi về / khi next trỏ ra ngoài (open redirect) (F3)", () => {
    withSearch("?next=https%3A%2F%2Fevil.com");
    clickGoogle();
    expect(social).toHaveBeenCalledWith(expect.objectContaining({ callbackURL: "/" }));
  });
});

describe("SocialButtons — không còn dòng nhắc điều khoản (R-04)", () => {
  beforeEach(() => {
    process.env[G] = "true";
  });

  it("never renders a consent caption", () => {
    renderWithProviders(<SocialButtons />, { locale: "en" });
    expect(screen.queryByText(/By continuing you agree to the Terms of service/i)).toBeNull();
  });
});
