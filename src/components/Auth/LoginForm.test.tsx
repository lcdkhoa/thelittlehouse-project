import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import LoginForm from "./LoginForm";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh, back: vi.fn() }),
}));

const useBrand = vi.fn();
vi.mock("@/brands/BrandContext", () => ({ useBrand: () => useBrand() }));

vi.mock("@/components/Auth/QrLogin", () => ({
  default: () => <div data-testid="qr-login">qr-login</div>,
}));

vi.mock("@/components/Auth/SocialButtons", () => ({
  default: ({ disabled }: { disabled?: boolean }) => (
    <div data-testid="social-buttons">{`social-disabled:${String(disabled)}`}</div>
  ),
}));

const signInEmail = vi.fn();
const signInMagicLink = vi.fn();
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    signIn: {
      email: (...args: unknown[]) => signInEmail(...args),
      magicLink: (...args: unknown[]) => signInMagicLink(...args),
    },
  },
}));

function renderForm() {
  return renderWithProviders(<LoginForm />);
}

beforeEach(() => {
  signInEmail.mockResolvedValue({ error: null });
  signInMagicLink.mockResolvedValue({ error: null });
  useBrand.mockReturnValue({ flags: { socialLogin: false } });
});

afterEach(() => {
  vi.clearAllMocks();
  window.history.pushState(null, "", "/");
});

describe("LoginForm", () => {
  it("renders the password sign-in form by default", () => {
    renderForm();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^sign in$/i })).toBeInTheDocument();
  });

  it("submits email/password and navigates on success", async () => {
    const u = userEvent.setup();
    renderForm();
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.type(screen.getByLabelText(/^password/i), "secret123");
    await u.click(screen.getByRole("button", { name: /^sign in$/i }));

    await waitFor(() => {
      expect(signInEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: "jane@example.com", password: "secret123" }),
      );
    });
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(refresh).toHaveBeenCalled();
  });

  it("shows an error alert when sign-in fails", async () => {
    signInEmail.mockResolvedValueOnce({ error: { message: "Invalid credentials" } });
    const u = userEvent.setup();
    renderForm();
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.type(screen.getByLabelText(/^password/i), "wrong");
    await u.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByText("Invalid credentials")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("redirects to verify-email when EMAIL_NOT_VERIFIED", async () => {
    signInEmail.mockResolvedValueOnce({ error: { code: "EMAIL_NOT_VERIFIED" } });
    const u = userEvent.setup();
    renderForm();
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.type(screen.getByLabelText(/^password/i), "secret123");
    await u.click(screen.getByRole("button", { name: /^sign in$/i }));

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith(expect.stringContaining("email=jane%40example.com"));
    });
  });

  it("switches to magic-link mode and sends a magic link", async () => {
    const u = userEvent.setup();
    renderForm();
    await u.click(screen.getByText(/sign in with email link/i));
    // Password field should be gone in magic-link mode
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();

    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.click(screen.getByRole("button", { name: /send sign-in link/i }));

    await waitFor(() => expect(signInMagicLink).toHaveBeenCalled());
    expect(await screen.findByText(/jane@example.com/)).toBeInTheDocument();
  });

  it("shows an error when magic link send fails", async () => {
    signInMagicLink.mockResolvedValueOnce({ error: { message: "Magic link failed" } });
    const u = userEvent.setup();
    renderForm();
    await u.click(screen.getByText(/sign in with email link/i));
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.click(screen.getByRole("button", { name: /send sign-in link/i }));

    expect(await screen.findByText("Magic link failed")).toBeInTheDocument();
  });

  it("switches to QR mode and back", async () => {
    const u = userEvent.setup();
    renderForm();
    await u.click(screen.getByText(/sign in with qr code/i));
    expect(screen.getByTestId("qr-login")).toBeInTheDocument();

    await u.click(screen.getByText(/back to sign in/i));
    expect(screen.getByLabelText(/^password/i)).toBeInTheDocument();
  });

  it("switches to magic-link mode and back to password mode", async () => {
    const u = userEvent.setup();
    renderForm();
    await u.click(screen.getByText(/sign in with email link/i));
    expect(screen.queryByLabelText(/^password/i)).not.toBeInTheDocument();

    await u.click(screen.getByText(/sign in with password/i));
    expect(screen.getByLabelText(/^password/i)).toBeInTheDocument();
    expect(screen.getByText(/sign in with email link/i)).toBeInTheDocument();
  });

  it("renders social buttons when the brand enables social login", () => {
    useBrand.mockReturnValue({ flags: { socialLogin: true } });
    renderForm();
    expect(screen.getByTestId("social-buttons")).toBeInTheDocument();
  });

  it("shows a generic sign-in-failed message when the server error carries no message", async () => {
    signInEmail.mockResolvedValueOnce({ error: { code: "SOME_OTHER_ERROR" } });
    const u = userEvent.setup();
    renderForm();
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.type(screen.getByLabelText(/^password/i), "secret123");
    await u.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByText("Sign-in failed.")).toBeInTheDocument();
  });

  it("shows a generic magic-link-failed message when the server error carries no message", async () => {
    signInMagicLink.mockResolvedValueOnce({ error: {} });
    const u = userEvent.setup();
    renderForm();
    await u.click(screen.getByText(/sign in with email link/i));
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.click(screen.getByRole("button", { name: /send sign-in link/i }));

    expect(await screen.findByText("Could not send the sign-in link.")).toBeInTheDocument();
  });

  it("shows a generic error when the sign-in call rejects with a non-Error value", async () => {
    signInEmail.mockRejectedValueOnce("network dropped");
    const u = userEvent.setup();
    renderForm();
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.type(screen.getByLabelText(/^password/i), "secret123");
    await u.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("redirects to a valid same-origin ?next= path on successful sign-in", async () => {
    window.history.pushState(null, "", "/login?next=%2Fdashboard");
    const u = userEvent.setup();
    renderForm();
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.type(screen.getByLabelText(/^password/i), "secret123");
    await u.click(screen.getByRole("button", { name: /^sign in$/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard"));
  });

  it("next an toàn như link chia sẻ phải thắng và được ưu tiên (D-391)", async () => {
    const shareLink = "/courses/he-tieu-hoa/learn?share=abc123";
    window.history.pushState(null, "", `/login?next=${encodeURIComponent(shareLink)}`);
    const u = userEvent.setup();
    renderForm();
    await u.type(screen.getByLabelText(/email/i), "student@example.com");
    await u.type(screen.getByLabelText(/^password/i), "secret123");
    await u.click(screen.getByRole("button", { name: /^sign in$/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith(shareLink));
  });

  it("không có next thì fallback về HOME (/) để server chọn trang theo vai", async () => {
    window.history.pushState(null, "", "/login");
    const u = userEvent.setup();
    renderForm();
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.type(screen.getByLabelText(/^password/i), "secret123");
    await u.click(screen.getByRole("button", { name: /^sign in$/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });

  it("falls back to HOME (/) when ?next= is not a same-origin path", async () => {
    window.history.pushState(null, "", "/login?next=evilhost.com");
    const u = userEvent.setup();
    renderForm();
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.type(screen.getByLabelText(/^password/i), "secret123");
    await u.click(screen.getByRole("button", { name: /^sign in$/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });

  it("falls back to HOME (/) when ?next= is protocol-relative (//)", async () => {
    window.history.pushState(null, "", "/login?next=%2F%2Fevil.com");
    const u = userEvent.setup();
    renderForm();
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.type(screen.getByLabelText(/^password/i), "secret123");
    await u.click(screen.getByRole("button", { name: /^sign in$/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });

  it("falls back to HOME (/) when ?next= contains a backslash", async () => {
    window.history.pushState(null, "", "/login?next=%2F%5Cevil.com");
    const u = userEvent.setup();
    renderForm();
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.type(screen.getByLabelText(/^password/i), "secret123");
    await u.click(screen.getByRole("button", { name: /^sign in$/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });

  it("hiện banner tử tế khi Google trả account_not_linked", async () => {
    window.history.pushState(null, "", "/login?error=account_not_linked");
    renderWithProviders(<LoginForm />, { locale: "vi" });
    expect(await screen.findByText(/chưa xác minh/i)).toBeInTheDocument();
  });

  it("mã lỗi lạ không làm vỡ trang, cũng không doạ người dùng bằng chuỗi máy móc", () => {
    window.history.pushState(null, "", "/login?error=some_unknown_thing");
    renderWithProviders(<LoginForm />, { locale: "vi" });
    expect(screen.queryByText(/chưa xác minh/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/some_unknown_thing/)).not.toBeInTheDocument();
  });

  it("không có ?error= thì không có banner nào", () => {
    renderWithProviders(<LoginForm />, { locale: "vi" });
    expect(screen.queryByText(/chưa xác minh/i)).not.toBeInTheDocument();
  });

  it("magic link request passes errorCallbackURL /login", async () => {
    window.history.pushState(null, "", "/login");
    const u = userEvent.setup();
    renderForm();
    await u.click(screen.getByText(/sign in with email link/i));
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.click(screen.getByRole("button", { name: /send sign-in link/i }));

    await waitFor(() =>
      expect(signInMagicLink).toHaveBeenCalledWith(
        expect.objectContaining({
          email: "jane@example.com",
          callbackURL: "/",
          errorCallbackURL: "/login",
        }),
      ),
    );
  });

  it("?error=new_user_signup_disabled shows the no-account notice with a link to /signup", async () => {
    window.history.pushState(null, "", "/login?error=new_user_signup_disabled");
    renderWithProviders(<LoginForm />, { locale: "vi" });
    expect(await screen.findByText(/Email này chưa có tài khoản/i)).toBeInTheDocument();
    const cta = screen.getByRole("link", { name: /Tạo tài khoản/i });
    expect(cta).toHaveAttribute("href", "/signup");
  });

  it("?error=new_user_signup_disabled mang ?next= thì CTA Đăng ký giữ next", async () => {
    const nextTarget = "/courses/x/learn?share=t";
    window.history.pushState(
      null,
      "",
      `/login?error=new_user_signup_disabled&next=${encodeURIComponent(nextTarget)}`,
    );
    renderWithProviders(<LoginForm />, { locale: "vi" });
    expect(await screen.findByText(/Email này chưa có tài khoản/i)).toBeInTheDocument();
    await waitFor(() => {
      const cta = screen.getByRole("link", { name: /Tạo tài khoản/i });
      expect(cta).toHaveAttribute("href", `/signup?next=${encodeURIComponent(nextTarget)}`);
    });
  });

  it("other error codes do not show the no-account notice", () => {
    window.history.pushState(null, "", "/login?error=some_unknown_thing");
    renderWithProviders(<LoginForm />, { locale: "vi" });
    expect(screen.queryByText(/Email này chưa có tài khoản/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Tạo tài khoản/i })).not.toBeInTheDocument();
  });

  it("shows localized TEMP_PASSWORD_EXPIRED message when sign-in fails with expired temp password", async () => {
    signInEmail.mockResolvedValueOnce({
      error: { code: "TEMP_PASSWORD_EXPIRED", message: "TEMP_PASSWORD_EXPIRED" },
    });
    const u = userEvent.setup();
    renderWithProviders(<LoginForm />, { locale: "vi" });
    await u.type(screen.getByLabelText(/email/i), "jane@example.com");
    await u.type(screen.getByLabelText(/^mật khẩu/i), "temp1234");
    await u.click(screen.getByRole("button", { name: /^đăng nhập$/i }));

    expect(
      await screen.findByText(
        "Mật khẩu tạm đã hết hạn. Hãy liên hệ quản trị viên để được cấp lại.",
      ),
    ).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
