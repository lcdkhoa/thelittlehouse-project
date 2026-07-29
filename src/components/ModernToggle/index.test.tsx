import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernToggle from "./index";

/**
 * ModernToggle — the app's only on/off switch. It forwards Switch props and
 * forks on three things: a fixed-width centering slot, a `size`, and whether it
 * renders its own label (which is what most call sites use).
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

  describe("with a label", () => {
    it("labels the switch, so clicking the text toggles it", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      renderWithProviders(
        <ModernToggle checked={false} onChange={onChange} label="Bật tự động lưu" />,
      );
      // The accessible name comes from the label — that is the point of the prop.
      expect(screen.getByRole("switch", { name: "Bật tự động lưu" })).toBeInTheDocument();
      await user.click(screen.getByText("Bật tự động lưu"));
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    it("takes a rich node as the label", () => {
      renderWithProviders(
        <ModernToggle
          checked
          label={
            <span>
              Chấm điểm từng phần <em>beta</em>
            </span>
          }
        />,
      );
      expect(screen.getByText("beta")).toBeInTheDocument();
      expect(screen.getByRole("switch")).toBeChecked();
    });

    it("disables the label row with the switch", async () => {
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      const onChange = vi.fn();
      renderWithProviders(<ModernToggle checked disabled onChange={onChange} label="Khoá" />);
      expect(screen.getByRole("switch")).toBeDisabled();
      // Clicking the text of a disabled row must not toggle either.
      await user.click(screen.getByText("Khoá"));
      expect(onChange).not.toHaveBeenCalled();
    });

    it("keeps the switch working when the label sits before it", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      renderWithProviders(
        <ModernToggle checked={false} onChange={onChange} label="Trước" labelPlacement="start" />,
      );
      await user.click(screen.getByRole("switch", { name: "Trước" }));
      expect(onChange).toHaveBeenCalledTimes(1);
    });
  });

  describe("sizing", () => {
    // `toggleSize` is styling-only: it must be filtered out before it reaches the
    // DOM, or React logs an unknown-prop warning on every render.
    it("never leaks the styling prop onto the DOM", () => {
      const warn = vi.spyOn(console, "error").mockImplementation(() => {});
      const { container } = renderWithProviders(<ModernToggle checked size="small" />);
      expect(container.querySelector("[toggleSize]")).toBeNull();
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });

    it("stays a working switch at either size", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      renderWithProviders(
        <ModernToggle size="small" checked={false} onChange={onChange} label="Nhỏ" />,
      );
      await user.click(screen.getByRole("switch", { name: "Nhỏ" }));
      expect(onChange).toHaveBeenCalledTimes(1);
    });
  });
});
