import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernChip from "./index";

describe("<ModernChip />", () => {
  it("renders its label", () => {
    renderWithProviders(<ModernChip label="Mới" />);
    expect(screen.getByText("Mới")).toBeInTheDocument();
  });

  it("defaults to the neutral tone", () => {
    const { container } = renderWithProviders(<ModernChip label="X" />);
    expect(container.querySelector(".MuiChip-root")).toHaveAttribute("data-tone", "neutral");
  });

  it.each([
    "neutral",
    "success",
    "warning",
    "error",
    "info",
    "son",
    "ultra",
    "brand",
  ] as const)(
    "reflects the %s tone via data-tone",
    (tone) => {
      const { container } = renderWithProviders(<ModernChip tone={tone} label="X" />);
      expect(container.querySelector(".MuiChip-root")).toHaveAttribute("data-tone", tone);
    },
  );

  it("shows the sparkle icon for the ultra tone", () => {
    const { container } = renderWithProviders(<ModernChip tone="ultra" label="Ultra" />);
    expect(container.querySelector(".MuiChip-icon")).not.toBeNull();
  });

  it("renders no icon for a plain neutral chip", () => {
    const { container } = renderWithProviders(<ModernChip label="X" />);
    expect(container.querySelector(".MuiChip-icon")).toBeNull();
  });
});
