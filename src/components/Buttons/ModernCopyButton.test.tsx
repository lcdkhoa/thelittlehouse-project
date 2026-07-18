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
    expect(screen.getByTestId("ContentCopyIcon")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button"));
    expect(writeText).toHaveBeenCalledWith("hello");
    await waitFor(() => expect(screen.getByTestId("CheckIcon")).toBeInTheDocument());
  });

  it("keeps the copy icon and logs when the clipboard write fails", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    renderWithProviders(withSnackbar(<ModernCopyButton value="x" />), { locale: "en" });
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(console.error).toHaveBeenCalled());
    expect(screen.getByTestId("ContentCopyIcon")).toBeInTheDocument();
  });

  it("uses a custom tooltip label for the accessible name", () => {
    writeText.mockResolvedValue(undefined);
    renderWithProviders(withSnackbar(<ModernCopyButton value="x" tooltipText="Copy code" />), {
      locale: "en",
    });
    expect(screen.getByRole("button", { name: "Copy code" })).toBeInTheDocument();
  });
});
