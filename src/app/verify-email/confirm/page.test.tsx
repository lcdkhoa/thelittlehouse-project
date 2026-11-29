import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { HOME } from "@/configs/constants";
import ConfirmVerifyForm from "./ConfirmVerifyForm";

/**
 * Screen where the learner types the sign-up password to finish verifying the
 * email; the link is opened from the verification email by a signed-out user.
 * The server decodes WHICH address is being verified from the signed token
 * (spec §3.1.3) and hands it down as a prop — `?email=` is never trusted here.
 */
const sendVerificationEmail = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth-client", () => ({ authClient: { sendVerificationEmail } }));

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace, refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/verify-email/confirm",
  useParams: () => ({}),
}));

const assign = vi.fn();
const fetchMock = vi.fn();
const originalLocation = window.location;

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;
type FormProps = Partial<Parameters<typeof ConfirmVerifyForm>[0]>;
const render = (props: FormProps = {}) =>
  renderWithProviders(
    withSnackbar(
      <ConfirmVerifyForm token="t" next={null} email={null} linkStatus="valid" {...props} />,
    ),
    { locale: "en" },
  );

const jsonResponse = (body: unknown, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });

beforeEach(() => {
  vi.clearAllMocks();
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
    render({ token: null });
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

  it("shows localized TEMP_PASSWORD_EXPIRED alert when the temporary password has expired", async () => {
    fetchMock.mockReturnValueOnce(
      jsonResponse({ success: false, error: "TEMP_PASSWORD_EXPIRED" }, 403),
    );
    render();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "temp1234" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(
      await screen.findByText(
        "Your temporary password has expired. Please contact an administrator for a new one.",
      ),
    ).toBeInTheDocument();
  });

  it("posts the token, password and next path then navigates to the server-provided next", async () => {
    fetchMock.mockReturnValueOnce(
      jsonResponse({ success: true, data: { next: "/courses/abc/learn?share=t" } }),
    );
    render({ next: "/courses/abc/learn?share=t" });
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

  it("shows a throttling message instead of a raw error when rate-limited", async () => {
    fetchMock.mockReturnValueOnce(
      jsonResponse({ success: false, error: "TOO_MANY_REQUESTS" }, 429),
    );
    render();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(
      await screen.findByText("Too many attempts. Please wait a few minutes and try again."),
    ).toBeInTheDocument();
  });

  it("carries the next path through when the link was already used", async () => {
    fetchMock.mockReturnValueOnce(jsonResponse({ success: false, error: "ALREADY_VERIFIED" }, 409));
    render({ next: "/courses/abc/learn?share=t" });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith("/login?next=%2Fcourses%2Fabc%2Flearn%3Fshare%3Dt"),
    );
  });

  it("renders the verified address as a read-only field", () => {
    render({ email: "jane@example.com" });
    const field = screen.getByLabelText("Email");
    expect(field).toHaveAttribute("id", "verify-confirm-email-display");
    expect(field).toHaveValue("jane@example.com");
    expect(field).toHaveAttribute("readonly");
    expect(field).toHaveAttribute("autocomplete", "username");
  });

  it("shows no address field when the token carried none", () => {
    render({ email: null });
    expect(document.getElementById("verify-confirm-email-display")).toBeNull();
    expect(screen.queryByLabelText("Email")).toBeNull();
  });

  it("resends straight to the address decoded from the token when it is known", async () => {
    fetchMock.mockReturnValueOnce(
      jsonResponse({ success: false, error: "VERIFY_LINK_INVALID" }, 400),
    );
    sendVerificationEmail.mockResolvedValueOnce({ error: null });
    render({ email: "jane@example.com", next: "/courses/abc/learn?share=t" });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(
      await screen.findByText(
        "This verification link is invalid or has expired. Please resend the verification email.",
      ),
    ).toBeInTheDocument();
    expect(document.getElementById("verify-confirm-email")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Resend verification email" }));
    await waitFor(() =>
      expect(sendVerificationEmail).toHaveBeenCalledWith({
        email: "jane@example.com",
        callbackURL: "/courses/abc/learn?share=t",
      }),
    );
  });

  it("reveals the password behind a show/hide toggle", () => {
    render();
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: /password/i }));
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
  });

  it("links a learner who did not set the password to /forgot-password", () => {
    render();
    expect(screen.getByText("Set a new password").closest("a")).toHaveAttribute(
      "href",
      "/forgot-password",
    );
  });

  it("reports an expired link up front and resends to the known address", async () => {
    sendVerificationEmail.mockResolvedValueOnce({ error: null });
    render({ linkStatus: "expired", email: "jane@example.com" });
    expect(
      screen.getByText(
        "This verification link is invalid or has expired. Please resend the verification email.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).toBeNull();
    expect(document.getElementById("verify-confirm-email")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Resend verification email" }));
    await waitFor(() =>
      expect(sendVerificationEmail).toHaveBeenCalledWith({
        email: "jane@example.com",
        callbackURL: "/",
      }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports an invalid link up front and asks for the address", async () => {
    sendVerificationEmail.mockResolvedValueOnce({ error: null });
    render({ linkStatus: "invalid", email: null });
    expect(
      screen.getByText(
        "This verification link is invalid or has expired. Please resend the verification email.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).toBeNull();
    const email = screen.getByLabelText("Email");
    expect(email).toHaveAttribute("id", "verify-confirm-email");
    fireEvent.change(email, { target: { value: "jane@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Resend verification email" }));
    await waitFor(() =>
      expect(sendVerificationEmail).toHaveBeenCalledWith({
        email: "jane@example.com",
        callbackURL: "/",
      }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows a 5xx as a toast, not a banner, and keeps the password", async () => {
    fetchMock.mockReturnValueOnce(jsonResponse({ success: false }, 500));
    render();
    const password = screen.getByLabelText("Password");
    fireEvent.change(password, { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
    const alerts = screen.getAllByRole("alert");
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts.every((el) => el.closest(".MuiSnackbar-root"))).toBe(true);
    expect(password).toHaveValue("secret123");
  });

  it("sanitises an unsafe next path when resending the verification email", async () => {
    sendVerificationEmail.mockResolvedValueOnce({ error: null });
    render({ linkStatus: "invalid", email: null, next: "//evil.com" });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "jane@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Resend verification email" }));
    await waitFor(() =>
      expect(sendVerificationEmail).toHaveBeenCalledWith({
        email: "jane@example.com",
        callbackURL: HOME,
      }),
    );
  });

  it("keeps a safe next path when resending the verification email", async () => {
    sendVerificationEmail.mockResolvedValueOnce({ error: null });
    render({ linkStatus: "invalid", email: null, next: "/courses/x" });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "jane@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Resend verification email" }));
    await waitFor(() =>
      expect(sendVerificationEmail).toHaveBeenCalledWith({
        email: "jane@example.com",
        callbackURL: "/courses/x",
      }),
    );
  });
});
