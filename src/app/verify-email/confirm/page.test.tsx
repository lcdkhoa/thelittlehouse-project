import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import VerifyEmailConfirmPage from "./page";

/**
 * Page where the learner types the sign-up password to finish verifying the
 * email; the link is opened from the verification email by a signed-out user.
 */
const sendVerificationEmail = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth-client", () => ({ authClient: { sendVerificationEmail } }));

const searchParams = vi.hoisted(() => ({ value: new URLSearchParams("token=t") }));
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace, refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/verify-email/confirm",
  useSearchParams: () => searchParams.value,
  useParams: () => ({}),
}));

const assign = vi.fn();
const fetchMock = vi.fn();
const originalLocation = window.location;

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;
const render = () =>
  renderWithProviders(withSnackbar(<VerifyEmailConfirmPage />), { locale: "en" });

const jsonResponse = (body: unknown, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });

beforeEach(() => {
  vi.clearAllMocks();
  searchParams.value = new URLSearchParams("token=t");
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: { ...window.location, assign },
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: originalLocation,
  });
  vi.unstubAllGlobals();
});

describe("VerifyEmailConfirmPage", () => {
  it("renders the password field and submit button without calling the API", () => {
    render();
    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("id", "verify-confirm-password");
    expect(screen.getByRole("button", { name: "Verify and sign in" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows the missing-token alert instead of the form", () => {
    searchParams.value = new URLSearchParams("");
    render();
    expect(
      screen.getByText(
        "This verification link is incomplete. Open the link from the email again or resend the verification email.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).toBeNull();
  });

  it("requires a password before calling the API and focuses the field", () => {
    render();
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(screen.getByText("Please enter your password.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByLabelText("Password"));
  });

  it("shows a field error for a wrong password", async () => {
    fetchMock.mockReturnValueOnce(
      jsonResponse({ success: false, error: "VERIFY_PASSWORD_WRONG", field: "password" }, 400),
    );
    render();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(
      await screen.findByText(
        "Incorrect password. If you didn't set this password, choose “Set a new password”.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
  });

  it("shows the invalid-link alert and lets the learner resend the email", async () => {
    fetchMock.mockReturnValueOnce(
      jsonResponse({ success: false, error: "VERIFY_LINK_INVALID" }, 400),
    );
    sendVerificationEmail.mockResolvedValueOnce({ error: null });
    render();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(
      await screen.findByText(
        "This verification link is invalid or has expired. Please resend the verification email.",
      ),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "jane@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Resend verification email" }));
    await waitFor(() =>
      expect(sendVerificationEmail).toHaveBeenCalledWith({
        email: "jane@example.com",
        callbackURL: "/",
      }),
    );
  });

  it("sends an already-verified learner to sign in", async () => {
    fetchMock.mockReturnValueOnce(jsonResponse({ success: false, error: "ALREADY_VERIFIED" }, 409));
    render();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
  });

  it("posts the token, password and next path then navigates to the server-provided next", async () => {
    searchParams.value = new URLSearchParams("token=t&next=%2Fcourses%2Fabc%2Flearn%3Fshare%3Dt");
    fetchMock.mockReturnValueOnce(
      jsonResponse({ success: true, data: { next: "/courses/abc/learn?share=t" } }),
    );
    render();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/account/verify-email",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            token: "t",
            password: "secret123",
            next: "/courses/abc/learn?share=t",
          }),
        }),
      ),
    );
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/courses/abc/learn?share=t"));
  });

  it("reports a network error when the request fails", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    render();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(await screen.findByText("Network error. Please try again.")).toBeInTheDocument();
  });

  it("links a learner who did not set the password to /forgot-password", () => {
    render();
    expect(screen.getByText("Set a new password").closest("a")).toHaveAttribute(
      "href",
      "/forgot-password",
    );
  });
});
