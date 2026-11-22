import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import SignupPage from "./page";

/**
 * Trang đăng ký. Trước D-326 nó render `SocialButtons` **vô điều kiện**, trong
 * khi `LoginForm` đã gate theo `flags.socialLogin` — nên brand nào tắt cờ (Học
 * Vui Online: redirect URI chưa đăng ký cho domain của họ) vẫn hiện nút Google ở
 * trang ĐĂNG KÝ, bấm vào là `redirect_uri_mismatch`.
 */

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

const useBrand = vi.fn();
vi.mock("@/brands/BrandContext", () => ({ useBrand: () => useBrand() }));

// Giả lập nút Google. Trang đăng ký KHÔNG còn cổng điều khoản quanh nút này
// (R-04): tài khoản Google mới tick điều khoản ở cổng chọn vai trò.
const { socialStarted, lastSocialProps } = vi.hoisted(() => ({
  socialStarted: vi.fn(),
  lastSocialProps: {
    current: null as { disabled?: boolean; beforeStart?: () => boolean } | null,
  },
}));
vi.mock("@/components/Auth/SocialButtons", () => ({
  default: (props: { disabled?: boolean; beforeStart?: () => boolean }) => {
    lastSocialProps.current = props;
    return (
      <button
        type="button"
        data-testid="social-buttons"
        onClick={() => {
          const allowed = props.beforeStart ? props.beforeStart() : true;
          if (allowed) socialStarted();
        }}
      >
        social
      </button>
    );
  },
}));

const signUpEmail = vi.fn();
vi.mock("@/lib/auth-client", () => ({
  authClient: { signUp: { email: (...args: unknown[]) => signUpEmail(...args) } },
}));

// AuthShell reads the brand for the logo + site name in its top row, so the
// stub has to be a whole-enough brand, not just the flags this file cares about.
const brandStub = (socialLogin: boolean) => ({
  siteName: "Ngôi Nhà Nhỏ",
  assets: { favicon: "/icon.ico" },
  flags: { socialLogin },
});

beforeEach(() => {
  vi.clearAllMocks();
  useBrand.mockReturnValue(brandStub(true));
  signUpEmail.mockResolvedValue({ error: null });
});

afterEach(() => {
  window.history.pushState(null, "", "/");
});

describe("SignupPage — gate OAuth theo brand", () => {
  it("brand bật socialLogin thì hiện nút đăng nhập mạng xã hội", () => {
    renderWithProviders(<SignupPage />);
    expect(screen.getByTestId("social-buttons")).toBeInTheDocument();
  });

  it("brand tắt socialLogin thì KHÔNG hiện (bug trước D-326)", () => {
    useBrand.mockReturnValue(brandStub(false));
    renderWithProviders(<SignupPage />);
    expect(screen.queryByTestId("social-buttons")).toBeNull();
  });
});

describe("SignupPage — vai trò gửi kèm khi đăng ký", () => {
  async function fillAndSubmit(role?: "teacher") {
    const user = userEvent.setup();
    renderWithProviders(<SignupPage />);
    // Neo bằng ^…: `/password/i` khớp cả nút hiện/ẩn mật khẩu của ModernTextField
    // (nó mang aria-label), nên query không neo sẽ báo "found multiple".
    await user.type(screen.getByLabelText(/^Full name/), "Khoa");
    await user.type(screen.getByLabelText(/^Email/), "a@test.dev");
    await user.type(screen.getByLabelText(/^Password/), "supersecret");
    if (role === "teacher") await user.click(screen.getByRole("radio", { name: /^Teacher/ }));
    // Cổng điều khoản (D-389) chặn mọi lần gửi chưa tick — mọi test về luồng
    // đăng ký phải đi qua nó, đúng như người dùng thật.
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /sign up/i }));
    return user;
  }

  it("mặc định gửi intendedRole=student và callbackURL là HOME (/) để server chọn trang theo vai", async () => {
    await fillAndSubmit();
    await waitFor(() => expect(signUpEmail).toHaveBeenCalled());
    expect(signUpEmail).toHaveBeenCalledWith(
      expect.objectContaining({ intendedRole: "student", email: "a@test.dev", callbackURL: "/" }),
    );
  });

  it("chọn giáo viên thì gửi intendedRole=teacher", async () => {
    await fillAndSubmit("teacher");
    await waitFor(() => expect(signUpEmail).toHaveBeenCalled());
    expect(signUpEmail).toHaveBeenCalledWith(expect.objectContaining({ intendedRole: "teacher" }));
  });

  it("email sign-up sends acceptTerms: true with intendedRole", async () => {
    await fillAndSubmit("teacher");
    await waitFor(() => expect(signUpEmail).toHaveBeenCalled());
    expect(signUpEmail).toHaveBeenCalledWith(
      expect.objectContaining({ acceptTerms: true, intendedRole: "teacher" }),
    );
  });

  it("đăng ký xong thì đưa sang trang xác minh email, không tự đăng nhập", async () => {
    await fillAndSubmit();
    await waitFor(() => expect(push).toHaveBeenCalledWith(expect.stringContaining("a%40test.dev")));
  });

  // D-347/D5: nút đổi chữ sang "Creating account…" nhưng không có spinner.
  // Owner chốt: giữ động từ, thêm spinner bên cạnh (loadingPosition="start").
  it("hiện spinner cạnh nhãn 'Creating account…' trong lúc gửi", async () => {
    let release!: () => void;
    signUpEmail.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ error: null });
        }),
    );
    await fillAndSubmit();

    const btn = await screen.findByRole("button", { name: /Creating account/ });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(btn).color).not.toBe("rgba(0, 0, 0, 0)");
    expect(btn).toBeDisabled();
    release();
  });

  it("server báo lỗi thì hiện banner và KHÔNG điều hướng", async () => {
    signUpEmail.mockResolvedValue({ error: { message: "Email already taken" } });
    await fillAndSubmit();
    expect(await screen.findByText(/Email already taken/i)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("callbackURL = next an toàn từ query string", async () => {
    const nextTarget = "/courses/x/learn?share=t";
    window.history.pushState(null, "", `/signup?next=${encodeURIComponent(nextTarget)}`);
    await fillAndSubmit();
    await waitFor(() => expect(signUpEmail).toHaveBeenCalled());
    expect(signUpEmail).toHaveBeenCalledWith(expect.objectContaining({ callbackURL: nextTarget }));
  });

  it("next //evil.com ⇒ callbackURL HOME (/)", async () => {
    window.history.pushState(null, "", "/signup?next=%2F%2Fevil.com");
    await fillAndSubmit();
    await waitFor(() => expect(signUpEmail).toHaveBeenCalled());
    expect(signUpEmail).toHaveBeenCalledWith(expect.objectContaining({ callbackURL: "/" }));
  });

  it("next có # ⇒ callbackURL HOME (/)", async () => {
    window.history.pushState(null, "", "/signup?next=%2Fcourses%2Fx%23frag");
    await fillAndSubmit();
    await waitFor(() => expect(signUpEmail).toHaveBeenCalled());
    expect(signUpEmail).toHaveBeenCalledWith(expect.objectContaining({ callbackURL: "/" }));
  });

  it("footer link Đăng nhập mang ?next= an toàn khi có next", async () => {
    const nextTarget = "/courses/x/learn?share=t";
    window.history.pushState(null, "", `/signup?next=${encodeURIComponent(nextTarget)}`);
    renderWithProviders(<SignupPage />);
    await waitFor(() => {
      const link = screen.getByRole("link", { name: /sign in/i });
      expect(link).toHaveAttribute("href", `/login?next=${encodeURIComponent(nextTarget)}`);
    });
  });

  it("footer link Đăng nhập lùi về /login khi next độc hại hoặc không có", async () => {
    window.history.pushState(null, "", "/signup?next=%2F%2Fevil.com");
    renderWithProviders(<SignupPage />);
    const link = screen.getByRole("link", { name: /sign in/i });
    expect(link).toHaveAttribute("href", "/login");
  });
});

describe("SignupPage — cặp thẻ vai trò", () => {
  it("hai thẻ nằm trong MỘT nhóm radio, mặc định chọn học sinh", () => {
    renderWithProviders(<SignupPage />);
    const group = screen.getByRole("radiogroup");
    const radios = within(group).getAllByRole("radio");
    expect(radios).toHaveLength(2);
    expect(radios[0]).toBeChecked();
    expect(radios[1]).not.toBeChecked();
  });

  it("bấm thẻ giáo viên thì đổi thẻ được đánh dấu — chỉ một thẻ được chọn", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SignupPage />);
    await user.click(screen.getByRole("radio", { name: /^Teacher/ }));
    expect(screen.getByRole("radio", { name: /^Teacher/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /^Student/ })).not.toBeChecked();
  });
});

describe("SignupPage — cổng chấp nhận điều khoản (D-389)", () => {
  async function fill() {
    const user = userEvent.setup();
    renderWithProviders(<SignupPage />);
    await user.type(screen.getByLabelText(/^Full name/), "Khoa");
    await user.type(screen.getByLabelText(/^Email/), "a@test.dev");
    await user.type(screen.getByLabelText(/^Password/), "supersecret");
    return user;
  }

  it("không tạo tài khoản khi chưa tick, và nói rõ vì sao", async () => {
    const user = await fill();
    await user.click(screen.getByRole("button", { name: /sign up/i }));
    expect(signUpEmail).not.toHaveBeenCalled();
    expect(screen.getByText(/must accept the Terms of service/i)).toBeInTheDocument();
  });

  it("KHÔNG khoá nút gửi — nút mờ giấu mất chỗ sai (D-317)", async () => {
    await fill();
    expect(screen.getByRole("button", { name: /sign up/i })).not.toBeDisabled();
  });

  it("tick rồi thì gửi được", async () => {
    const user = await fill();
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /sign up/i }));
    await waitFor(() => expect(signUpEmail).toHaveBeenCalled());
  });

  it("tắt câu lỗi ngay lúc người ta tick, không bắt bấm gửi lần nữa", async () => {
    const user = await fill();
    await user.click(screen.getByRole("button", { name: /sign up/i }));
    expect(screen.getByText(/must accept the Terms of service/i)).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox"));
    expect(screen.queryByText(/must accept the Terms of service/i)).not.toBeInTheDocument();
  });

  it("đưa con trỏ về ô tick, để người ta thấy ngay phải sửa ở đâu", async () => {
    const user = await fill();
    await user.click(screen.getByRole("button", { name: /sign up/i }));
    expect(screen.getByRole("checkbox")).toHaveFocus();
  });

  it("server TERMS_NOT_ACCEPTED shows the consent field error", async () => {
    signUpEmail.mockResolvedValue({
      error: { code: "TERMS_NOT_ACCEPTED", message: "TERMS_NOT_ACCEPTED" },
    });
    const user = await fill();
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /sign up/i }));
    await waitFor(() =>
      expect(screen.getByRole("checkbox")).toHaveAttribute("aria-invalid", "true"),
    );
    expect(screen.getByText(/must accept the Terms of service/i)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("Google button starts OAuth without ticking the box", async () => {
    const user = await fill();
    await user.click(screen.getByTestId("social-buttons"));
    expect(lastSocialProps.current?.beforeStart).toBeUndefined();
    expect(socialStarted).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/must accept the Terms of service/i)).not.toBeInTheDocument();
  });
});

describe("SignupPage — 3 bước khởi đầu trong mỗi thẻ vai trò", () => {
  /** Thẻ là một <label> bọc radio; thứ tự render là học sinh → giáo viên. */
  function cardLabels() {
    const labels = screen
      .getAllByRole("radio")
      .map((radio) => radio.closest("label") as HTMLElement);
    expect(labels).toHaveLength(2);
    return { student: labels[0], teacher: labels[1] };
  }

  it("thẻ giáo viên kể 3 bước của giáo viên, không kể bước của học sinh", () => {
    renderWithProviders(<SignupPage />);
    const { teacher } = cardLabels();
    expect(within(teacher).getByTestId("role-steps").children).toHaveLength(3);
    expect(
      within(teacher).getByText(/^(?:Mở lớp và gửi link|Open a class and share the link)$/),
    ).toBeInTheDocument();
    expect(within(teacher).queryByText(/^(?:Học bài đầu tiên|Take your first lesson)$/)).toBeNull();
  });

  it("thẻ học sinh kể 3 bước của học sinh, không kể bước của giáo viên", () => {
    renderWithProviders(<SignupPage />);
    const { student } = cardLabels();
    expect(within(student).getByTestId("role-steps").children).toHaveLength(3);
    expect(
      within(student).getByText(/^(?:Học bài đầu tiên|Take your first lesson)$/),
    ).toBeInTheDocument();
    expect(within(student).queryByText(/^(?:Tạo khoá học|Create a course)$/)).toBeNull();
  });
});
