import { describe, expect, it } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../test/render";
import ModernHelpTooltip from "./index";

/**
 * ModernHelpTooltip — icon button that reveals an explanatory tooltip. Branches:
 * the accessible label (default vs custom), each variant's icon, and the `html`
 * body path that renders a trusted HTML string.
 */
describe("<ModernHelpTooltip />", () => {
  it("uses the default accessible label", () => {
    renderWithProviders(<ModernHelpTooltip title="Some hint" />);
    expect(screen.getByRole("button", { name: "More information" })).toBeInTheDocument();
  });

  it("uses a custom accessible label when given", () => {
    renderWithProviders(<ModernHelpTooltip title="Some hint" ariaLabel="Slug help" />);
    expect(screen.getByRole("button", { name: "Slug help" })).toBeInTheDocument();
  });

  it("reveals the tooltip body on hover", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernHelpTooltip title="Explains the field" />);
    await user.hover(screen.getByRole("button", { name: "More information" }));
    expect(await screen.findByText("Explains the field")).toBeInTheDocument();
  });

  it("renders a trusted HTML body when html is set", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ModernHelpTooltip html title="<b>bold</b> hint" ariaLabel="rich" />,
    );
    await user.hover(screen.getByRole("button", { name: "rich" }));
    await waitFor(() => {
      // The <b> is parsed as real markup, not shown as literal text.
      expect(document.querySelector("b")?.textContent).toBe("bold");
    });
  });

  it("renders every variant without error", () => {
    for (const variant of ["help", "info", "warning", "error"] as const) {
      const { unmount } = renderWithProviders(
        <ModernHelpTooltip title="x" variant={variant} ariaLabel={`v-${variant}`} />,
      );
      expect(screen.getByRole("button", { name: `v-${variant}` })).toBeInTheDocument();
      unmount();
    }
  });
});
