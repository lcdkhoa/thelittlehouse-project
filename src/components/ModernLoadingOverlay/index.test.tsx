import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernLoadingOverlay from "./index";

/**
 * ModernLoadingOverlay — blocking spinner driven by `open`, with a default or custom
 * label. MUI's Backdrop keeps the content mounted but hidden when closed.
 */
describe("<ModernLoadingOverlay />", () => {
  it("shows the default 'processing' label when open", () => {
    renderWithProviders(<ModernLoadingOverlay open />);
    expect(screen.getByText("Processing…")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Processing…" })).toBeInTheDocument();
  });

  it("shows a custom label when provided", () => {
    renderWithProviders(<ModernLoadingOverlay open label="Saving your work" />);
    expect(screen.getByText("Saving your work")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Saving your work" })).toBeInTheDocument();
  });

  it("names the progressbar in Vietnamese by default", () => {
    renderWithProviders(<ModernLoadingOverlay open />, { locale: "vi" });
    expect(screen.getByRole("progressbar", { name: "Đang xử lý…" })).toBeInTheDocument();
  });

  it("is visually hidden when closed", () => {
    renderWithProviders(<ModernLoadingOverlay open={false} label="hidden state" />);
    // Backdrop applies visibility:hidden when not open.
    const label = screen.getByText("hidden state");
    const backdrop = label.closest(".MuiBackdrop-root");
    expect(backdrop).toHaveStyle({ visibility: "hidden" });
  });
});
