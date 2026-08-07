import { beforeEach, describe, expect, it, vi } from "vitest";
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

vi.mock("@/components/Auth/SocialButtons", () => ({
  default: () => <div data-testid="social-buttons">social</div>,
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
    if (role === "teacher") await user.click(screen.getByRole("radio", { name: /teacher/i }));
    await user.click(screen.getByRole("button", { name: /sign up/i }));
    return user;
  }

  it("mặc định gửi intendedRole=student — form ĐÃ hỏi, nên server đóng dấu ngay", async () => {
    await fillAndSubmit();
    await waitFor(() => expect(signUpEmail).toHaveBeenCalled());
    expect(signUpEmail).toHaveBeenCalledWith(
      expect.objectContaining({ intendedRole: "student", email: "a@test.dev" }),
    );
  });

  it("chọn giáo viên thì gửi intendedRole=teacher", async () => {
    await fillAndSubmit("teacher");
    await waitFor(() => expect(signUpEmail).toHaveBeenCalled());
    expect(signUpEmail).toHaveBeenCalledWith(expect.objectContaining({ intendedRole: "teacher" }));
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
    await user.click(screen.getByRole("radio", { name: /teacher/i }));
    expect(screen.getByRole("radio", { name: /teacher/i })).toBeChecked();
    expect(screen.getByRole("radio", { name: /student/i })).not.toBeChecked();
  });
});
