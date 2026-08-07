import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import ResetPasswordPage from "./page";

/**
 * Set-a-new-password page. Had no test file at all (D-305 gap); this covers the
 * happy path, the two local guards, and the loading feedback D-347/D5 added.
 */
const resetPassword = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth-client", () => ({ authClient: { resetPassword } }));

const push = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

const searchParams = vi.hoisted(() => ({ value: new URLSearchParams("token=tok-1") }));
// test/setup.ts already mocks the whole module; importActual here would pull the
// REAL useRouter back in and break LocaleProvider ("app router not mounted").
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => searchParams.value,
  useParams: () => ({}),
}));

const render = () => renderWithProviders(<ResetPasswordPage />, { locale: "en" });
const fill = (pw: string, confirm: string) => {
  fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: pw } });
  fireEvent.change(screen.getByLabelText(/Confirm/), { target: { value: confirm } });
};
/** The submit button reuses `auth.reset.title` — the page heading text. */
const submit = () => screen.getByRole("button", { name: "Reset password" });

beforeEach(() => vi.clearAllMocks());

describe("ResetPasswordPage", () => {
  it("resets the password and sends the user to sign in", async () => {
    searchParams.value = new URLSearchParams("token=tok-1");
    resetPassword.mockResolvedValueOnce({ error: null });
    render();
    fill("new-pass-long", "new-pass-long");
    fireEvent.click(submit());

    await waitFor(() =>
      expect(resetPassword).toHaveBeenCalledWith({ newPassword: "new-pass-long", token: "tok-1" }),
    );
    expect(push).toHaveBeenCalledWith("/login?reset=1");
  });

  it("refuses a mismatch locally without calling the API", () => {
    searchParams.value = new URLSearchParams("token=tok-1");
    render();
    fill("new-pass-long", "different-pass");
    fireEvent.click(submit());

    expect(resetPassword).not.toHaveBeenCalled();
    expect(screen.getByText(/match/i)).toBeInTheDocument();
  });

  it("shows the invalid-link screen when the token is missing", () => {
    searchParams.value = new URLSearchParams("");
    render();
    expect(screen.getByText(/link is invalid or has expired/i)).toBeInTheDocument();
  });

  // D-347/D5: swapped to "Saving…" with no spinner. Verb kept, spinner beside it.
  it("spins beside the Saving… label while the reset is in flight", async () => {
    searchParams.value = new URLSearchParams("token=tok-1");
    let release!: () => void;
    resetPassword.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ error: null });
        }),
    );
    render();
    fill("new-pass-long", "new-pass-long");
    fireEvent.click(submit());

    const btn = await screen.findByRole("button", { name: /Saving/ });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(btn).color).not.toBe("rgba(0, 0, 0, 0)");
    expect(btn).toBeDisabled();
    release();
  });
});
