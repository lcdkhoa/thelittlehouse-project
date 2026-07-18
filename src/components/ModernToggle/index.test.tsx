import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernToggle from "./index";

/**
 * ModernToggle — themed on/off switch. It forwards Switch props and forks only on
 * whether a fixed-width centering slot is requested.
 */
describe("<ModernToggle />", () => {
  it("reflects the checked state and forwards onChange", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<ModernToggle checked={false} onChange={onChange} />);
    const sw = screen.getByRole("switch");
    expect(sw).not.toBeChecked();
    await user.click(sw);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("does not fire onChange when disabled", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onChange = vi.fn();
    renderWithProviders(<ModernToggle checked disabled onChange={onChange} />);
    const sw = screen.getByRole("switch");
    expect(sw).toBeDisabled();
    await user.click(sw);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("renders inside a centering slot when width is set", () => {
    renderWithProviders(<ModernToggle checked width={120} />);
    // Still a working switch, just wrapped for column alignment.
    expect(screen.getByRole("switch")).toBeChecked();
  });
});
