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

vi.mock("@/brands/BrandContext", () => ({ useBrand: () => ({ flags: { socialLogin: false } }) }));

vi.mock("@/components/Auth/QrLogin", () => ({
  default: () => <div data-testid="qr-login">qr-login</div>,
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
});

afterEach(() => {
  vi.clearAllMocks();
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
      expect(push).toHaveBeenCalledWith(
        expect.stringContaining("email=jane%40example.com"),
      );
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
});
