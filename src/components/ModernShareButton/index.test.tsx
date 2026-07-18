import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ModernShareButton from "./index";

/**
 * ModernShareButton — native share sheet when available, else copy-to-clipboard
 * with a confirmation toast. We drive both branches and assert the observable
 * result (which API was hit, what toast the user sees).
 */
const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

afterEach(() => {
  vi.unstubAllGlobals();
  // Remove any share/clipboard we attached to navigator.
  delete (navigator as unknown as { share?: unknown }).share;
});

describe("<ModernShareButton />", () => {
  it("uses the native share sheet when navigator.share exists", async () => {
    const user = userEvent.setup();
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { value: share, configurable: true });

    renderWithProviders(
      withSnackbar(<ModernShareButton title="Algebra 101" url="https://x.test/c/algebra" />),
    );
    await user.click(screen.getByRole("button", { name: /share/i }));

    await waitFor(() =>
      expect(share).toHaveBeenCalledWith({ title: "Algebra 101", url: "https://x.test/c/algebra" }),
    );
  });

  it("falls back to clipboard + a 'link copied' toast when share is unavailable", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    renderWithProviders(
      withSnackbar(<ModernShareButton url="https://x.test/c/algebra" />),
    );
    await user.click(screen.getByRole("button", { name: /share/i }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://x.test/c/algebra"));
    // The confirmation toast is shown.
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
  });

  it("also shows the private-course reminder toast when privateNotice is set", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });

    renderWithProviders(
      withSnackbar(<ModernShareButton url="https://x.test/c/p" privateNotice />),
    );
    await user.click(screen.getByRole("button", { name: /share/i }));
    // Two toasts fire in sequence; the reminder is the last state shown.
    expect(await screen.findByText(/invite|access|enrol|riêng tư/i)).toBeInTheDocument();
  });

  it("swallows a rejected/denied share without throwing (no toast)", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
      configurable: true,
    });

    renderWithProviders(withSnackbar(<ModernShareButton url="https://x.test/c/p" />));
    await user.click(screen.getByRole("button", { name: /share/i }));
    // The copy failed → no "link copied" confirmation appears.
    await waitFor(() => {
      expect(screen.queryByText("Link copied")).not.toBeInTheDocument();
    });
  });
});
