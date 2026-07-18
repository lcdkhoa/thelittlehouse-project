import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernAlert from "./index";

/**
 * ModernAlert — inline status message. Behavior forks on severity (icon/accent)
 * and on whether a close affordance is wired.
 */
describe("<ModernAlert />", () => {
  it("renders its children inside an alert region (default info severity)", () => {
    renderWithProviders(<ModernAlert>Heads up</ModernAlert>);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Heads up");
  });

  it("renders across every severity without error", () => {
    for (const severity of ["success", "error", "warning", "info"] as const) {
      const { unmount } = renderWithProviders(
        <ModernAlert severity={severity}>msg-{severity}</ModernAlert>,
      );
      expect(screen.getByRole("alert")).toHaveTextContent(`msg-${severity}`);
      unmount();
    }
  });

  it("shows a close button that fires onClose only when provided", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = renderWithProviders(
      <ModernAlert onClose={onClose}>closable</ModernAlert>,
    );
    await user.click(screen.getByRole("button", { name: "close" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(<ModernAlert>not closable</ModernAlert>);
    expect(screen.queryByRole("button", { name: "close" })).not.toBeInTheDocument();
  });
});
