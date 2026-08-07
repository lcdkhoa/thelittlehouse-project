import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import ForgotPasswordPage from "./page";

/**
 * Reset-link request. The page had no test file at all (part of the D-305 gap);
 * this covers the send flow and the loading feedback D-347/D5 added.
 */
const requestPasswordReset = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth-client", () => ({ authClient: { requestPasswordReset } }));

const render = () => renderWithProviders(<ForgotPasswordPage />, { locale: "en" });
const emailBox = () => screen.getByLabelText(/email/i);

beforeEach(() => vi.clearAllMocks());

describe("ForgotPasswordPage", () => {
  it("requests a reset link and confirms it was sent", async () => {
    requestPasswordReset.mockResolvedValueOnce({ error: null });
    render();
    fireEvent.change(emailBox(), { target: { value: "jane@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    await waitFor(() =>
      expect(requestPasswordReset).toHaveBeenCalledWith(
        expect.objectContaining({ email: "jane@example.com" }),
      ),
    );
    expect(await screen.findByText(/jane@example.com/)).toBeInTheDocument();
  });

  it("reports a failure instead of pretending the mail was sent", async () => {
    requestPasswordReset.mockResolvedValueOnce({ error: { message: "Unknown address" } });
    render();
    fireEvent.change(emailBox(), { target: { value: "nope@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByText("Unknown address")).toBeInTheDocument();
  });

  // D-347/D5: the button swapped to "Sending…" with no spinner. Owner's call —
  // keep the verb, spinner beside it — matching LoginForm, which already did this.
  it("spins beside the Sending… label while the request is in flight", async () => {
    let release!: () => void;
    requestPasswordReset.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ error: null });
        }),
    );
    render();
    fireEvent.change(emailBox(), { target: { value: "jane@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    const btn = await screen.findByRole("button", { name: /Sending/ });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(btn).color).not.toBe("rgba(0, 0, 0, 0)");
    expect(btn).toBeDisabled();
    release();
  });
});
