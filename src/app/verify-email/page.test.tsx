import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import VerifyEmailPage from "./page";

/**
 * "Check your inbox" screen with a resend button. Had no test file at all
 * (D-305 gap); covers resend, failure and the loading feedback D-347/D5 added.
 */
const sendVerificationEmail = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth-client", () => ({ authClient: { sendVerificationEmail } }));

const searchParams = vi.hoisted(() => ({ value: new URLSearchParams("email=jane@example.com") }));
// test/setup.ts already mocks the whole module; importActual here would pull the
// REAL useRouter back in and break LocaleProvider ("app router not mounted").
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => searchParams.value,
  useParams: () => ({}),
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;
const render = () => renderWithProviders(withSnackbar(<VerifyEmailPage />), { locale: "en" });
const resendBtn = () => screen.getByRole("button", { name: "Resend verification email" });

beforeEach(() => vi.clearAllMocks());

describe("VerifyEmailPage", () => {
  it("resends the verification email for the address in the query with callbackURL as HOME (/)", async () => {
    searchParams.value = new URLSearchParams("email=jane@example.com");
    sendVerificationEmail.mockResolvedValueOnce({ error: null });
    render();
    fireEvent.click(resendBtn());

    await waitFor(() =>
      expect(sendVerificationEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: "jane@example.com", callbackURL: "/" }),
      ),
    );
  });

  it("shows no resend button when the query carries no address", () => {
    searchParams.value = new URLSearchParams("");
    render();
    expect(screen.queryByRole("button", { name: "Resend verification email" })).toBeNull();
  });

  it("reports a failed resend", async () => {
    searchParams.value = new URLSearchParams("email=jane@example.com");
    sendVerificationEmail.mockResolvedValueOnce({ error: { message: "Rate limited" } });
    render();
    fireEvent.click(resendBtn());

    expect(await screen.findByText("Rate limited")).toBeInTheDocument();
  });

  // D-347/D5: swapped to "Sending…" with no spinner. Verb kept, spinner beside it.
  it("spins beside the Sending… label while the resend is in flight", async () => {
    searchParams.value = new URLSearchParams("email=jane@example.com");
    let release!: () => void;
    sendVerificationEmail.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ error: null });
        }),
    );
    render();
    fireEvent.click(resendBtn());

    const btn = await screen.findByRole("button", { name: /Sending/ });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(btn).toBeDisabled();
    release();
  });
});
