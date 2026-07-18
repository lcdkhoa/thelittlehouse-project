import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernTabs from "./index";

/**
 * ModernTabs — controlled segmented-pill tabs. Clicking a new segment emits its
 * value; clicking the already-active segment (or an attempt to deselect) is a
 * no-op; disabled segments never fire.
 */
const items = [
  { value: "a" as const, label: "Announcements" },
  { value: "b" as const, label: "Co-teachers" },
  { value: "c" as const, label: "Locked", disabled: true },
];

describe("<ModernTabs />", () => {
  it("marks the current value as selected", () => {
    renderWithProviders(<ModernTabs items={items} value="a" onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Announcements" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Co-teachers" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("emits the new value when a different segment is clicked", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<ModernTabs items={items} value="a" onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "Co-teachers" }));
    expect(onChange).toHaveBeenCalledWith("b");
  });

  it("is a no-op when the active segment is clicked again", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<ModernTabs items={items} value="a" onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "Announcements" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("never fires for a disabled segment", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onChange = vi.fn();
    renderWithProviders(<ModernTabs items={items} value="a" onChange={onChange} />);
    const locked = screen.getByRole("button", { name: "Locked" });
    expect(locked).toBeDisabled();
    await user.click(locked);
    expect(onChange).not.toHaveBeenCalled();
  });
});
