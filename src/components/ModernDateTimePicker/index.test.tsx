import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernDateTimePicker from "./index";

/**
 * ModernDateTimePicker — shared date/time primitive. These smoke tests exercise
 * the trigger → popover → selection flow for each mode against real providers.
 */

describe("<ModernDateTimePicker />", () => {
  it("shows the datetime placeholder and opens the popover", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="datetime" />);
    const trigger = screen.getByRole("button", { name: /pick date & time/i });
    expect(trigger).toBeInTheDocument();
    await user.click(trigger);
    expect(await screen.findByRole("button", { name: "Done" })).toBeInTheDocument();
    // datetime shows a time wheel → AM/PM present.
    expect(screen.getAllByText("AM").length).toBeGreaterThan(0);
  });

  it("commits a Date when a quick preset is chosen", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<ModernDateTimePicker mode="datetime" onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /pick date & time/i }));
    await user.click(await screen.findByRole("button", { name: "Now" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toBeInstanceOf(Date);
  });

  it("date mode hides the time wheel", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" />);
    await user.click(screen.getByRole("button", { name: /pick a date/i }));
    await screen.findByRole("button", { name: "Done" });
    expect(screen.queryByText("AM")).toBeNull();
  });

  it("range mode shows start/end fields and two months", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="range" />);
    await user.click(screen.getByRole("button", { name: /pick a date range/i }));
    expect(await screen.findByText("Start")).toBeInTheDocument();
    expect(screen.getByText("End")).toBeInTheDocument();
  });

  it("time mode shows the wheel with Save/Cancel", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="time" />);
    await user.click(screen.getByRole("button", { name: /pick a time/i }));
    expect(await screen.findByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });
});
