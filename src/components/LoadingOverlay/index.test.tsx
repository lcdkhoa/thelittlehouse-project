import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import LoadingOverlay from "./index";

/**
 * LoadingOverlay — blocking spinner driven by `open`, with a default or custom
 * label. MUI's Backdrop keeps the content mounted but hidden when closed.
 */
describe("<LoadingOverlay />", () => {
  it("shows the default 'processing' label when open", () => {
    renderWithProviders(<LoadingOverlay open />);
    expect(screen.getByText("Processing…")).toBeInTheDocument();
  });

  it("shows a custom label when provided", () => {
    renderWithProviders(<LoadingOverlay open label="Saving your work" />);
    expect(screen.getByText("Saving your work")).toBeInTheDocument();
  });

  it("is visually hidden when closed", () => {
    renderWithProviders(<LoadingOverlay open={false} label="hidden state" />);
    // Backdrop applies visibility:hidden when not open.
    const label = screen.getByText("hidden state");
    const backdrop = label.closest(".MuiBackdrop-root");
    expect(backdrop).toHaveStyle({ visibility: "hidden" });
  });
});
