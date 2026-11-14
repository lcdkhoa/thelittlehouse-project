import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ModernCopyButton from "./ModernCopyButton";

/** Copy-to-clipboard icon button: success swaps the icon; failure toasts. */

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;
const writeText = vi.fn();

beforeEach(() => {
  writeText.mockReset();
  Object.assign(navigator, { clipboard: { writeText } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("ModernCopyButton", () => {
  it("copies the value and swaps to the success icon", async () => {
    writeText.mockResolvedValue(undefined);
    renderWithProviders(withSnackbar(<ModernCopyButton value="hello" />), { locale: "en" });
    expect(screen.getByTestId("copy-icon")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button"));
    expect(writeText).toHaveBeenCalledWith("hello");
    await waitFor(() => expect(screen.getByTestId("check-icon")).toBeInTheDocument());
  });

  it("keeps the copy icon and logs when the clipboard write fails", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    renderWithProviders(withSnackbar(<ModernCopyButton value="x" />), { locale: "en" });
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(console.error).toHaveBeenCalled());
    expect(screen.getByTestId("copy-icon")).toBeInTheDocument();
  });

  it("uses a custom tooltip label for the accessible name", () => {
    writeText.mockResolvedValue(undefined);
    renderWithProviders(withSnackbar(<ModernCopyButton value="x" tooltipText="Copy code" />), {
      locale: "en",
    });
    expect(screen.getByRole("button", { name: "Copy code" })).toBeInTheDocument();
  });

  it("with label renders text and copies the value", async () => {
    writeText.mockResolvedValue(undefined);
    renderWithProviders(withSnackbar(<ModernCopyButton value="hello" label="Copy invite link" />), {
      locale: "en",
    });
    const button = screen.getByRole("button", { name: "Copy invite link" });
    expect(button).toHaveTextContent("Copy invite link");
    fireEvent.click(button);
    expect(writeText).toHaveBeenCalledWith("hello");
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
  });

  it("without label stays an icon button", () => {
    writeText.mockResolvedValue(undefined);
    renderWithProviders(withSnackbar(<ModernCopyButton value="hello" />), { locale: "en" });
    const button = screen.getByRole("button", { name: "Copy" });
    expect(button.textContent).toBe("");
  });
});
