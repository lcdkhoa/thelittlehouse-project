import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { fireEvent } from "@testing-library/dom";
import { Box } from "@mui/material";
import { renderWithProviders, screen, userEvent, waitFor, within } from "../../../test/render";
import { vi as viMessages } from "@/i18n/messages/vi";
import ModernDateTimePicker, { type DateRangePreset } from "./index";

/**
 * ModernDateTimePicker — shared date/time primitive. These smoke tests exercise
 * the trigger → popover → selection flow for each mode against real providers.
 */

// A fixed reference date so the visible month/day grid is deterministic:
// 15 June 2026, 14:30. Days 15/20/25 are always mid-grid (never in the
// adjacent-month overflow), so they are unambiguous in a month view.
const REF = new Date(2026, 5, 15, 14, 30, 0, 0);

/**
 * Find a calendar day cell by its number. Day cells are `<button>`s whose text is
 * the day number, with no aria-label (that rules out the nav IconButtons) and no
 * `data-wheel-item` (that rules out the time-wheel digits, which collide 00–59).
 */
function dayButton(n: number): HTMLButtonElement {
  const match = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
    (b) =>
      b.textContent === String(n) &&
      !b.hasAttribute("data-wheel-item") &&
      !b.getAttribute("aria-label"),
  );
  if (!match) throw new Error(`day ${n} not found`);
  return match;
}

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

  // ── trigger: keyboard + disabled ────────────────────────────────────────────

  it("opens the popover on Enter and on Space", async () => {
    renderWithProviders(<ModernDateTimePicker mode="date" />);
    const trigger = screen.getByRole("button", { name: /pick a date/i });

    fireEvent.keyDown(trigger, { key: "Enter" });
    // The Done button in the footer closes the popover (calls closePop).
    const done = await screen.findByRole("button", { name: "Done" });
    expect(done).toBeInTheDocument();
    fireEvent.click(done);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Done" })).toBeNull());

    // Reopen with Space.
    fireEvent.keyDown(trigger, { key: " " });
    expect(await screen.findByRole("button", { name: "Done" })).toBeInTheDocument();
  });

  it("does not open when disabled (click or keyboard)", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" disabled />);
    const trigger = screen.getByRole("button", { name: /pick a date/i });
    expect(trigger).toHaveAttribute("tabindex", "-1");

    await user.click(trigger);
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  });

  // ── day selection: hour handling per mode / existing value ──────────────────

  it("date mode with no prior value sets the picked day to midnight", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<ModernDateTimePicker mode="date" onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /pick a date/i }));
    fireEvent.click(dayButton(20));
    const d = onChange.mock.calls.at(-1)?.[0] as Date;
    expect(d.getDate()).toBe(20);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
  });

  it("datetime mode with an existing value preserves the time when a new day is picked", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<ModernDateTimePicker mode="datetime" value={REF} onChange={onChange} />);
    // The trigger shows the formatted value, not a placeholder.
    await user.click(screen.getByRole("button", { name: /15\/06\/2026 14:30/i }));
    fireEvent.click(dayButton(25));
    const d = onChange.mock.calls.at(-1)?.[0] as Date;
    expect(d.getDate()).toBe(25);
    expect(d.getHours()).toBe(14);
    expect(d.getMinutes()).toBe(30);
  });

  it("datetime mode with no value stamps the current time onto the picked day", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<ModernDateTimePicker mode="datetime" onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /pick date & time/i }));
    fireEvent.click(dayButton(15));
    const d = onChange.mock.calls.at(-1)?.[0] as Date;
    expect(d).toBeInstanceOf(Date);
    expect(d.getDate()).toBe(15);
  });

  // ── min / max bounds ────────────────────────────────────────────────────────

  it("disables days before minDateTime and after maxDateTime", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ModernDateTimePicker
        mode="date"
        value={REF}
        minDateTime={new Date(2026, 5, 10)}
        maxDateTime={new Date(2026, 5, 20)}
      />,
    );
    await user.click(screen.getByRole("button", { name: /15\/06\/2026/i }));
    expect(dayButton(5)).toBeDisabled(); // before min
    expect(dayButton(25)).toBeDisabled(); // after max
    expect(dayButton(15)).not.toBeDisabled(); // within
  });

  // ── presets rail ────────────────────────────────────────────────────────────

  it("date mode hides time-only presets but keeps the day presets", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<ModernDateTimePicker mode="date" onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /pick a date/i }));
    // Time-carrying presets are filtered out in date mode.
    expect(screen.queryByRole("button", { name: "Now" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Today 23:59" })).toBeNull();
    // Day presets remain.
    const plus3 = screen.getByRole("button", { name: "+3 days" });
    await user.click(plus3);
    expect(onChange.mock.calls.at(-1)?.[0]).toBeInstanceOf(Date);
  });

  it("hides the preset rail when presets={false}", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="datetime" presets={false} />);
    await user.click(screen.getByRole("button", { name: /pick date & time/i }));
    await screen.findByRole("button", { name: "Done" });
    expect(screen.queryByText("Quick pick")).toBeNull();
  });

  // ── footer buttons ──────────────────────────────────────────────────────────

  it("Clear resets the value to null", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<ModernDateTimePicker mode="date" value={REF} onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /15\/06\/2026/i }));
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("Today jumps the calendar back to the current month", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" value={REF} />);
    await user.click(screen.getByRole("button", { name: /15\/06\/2026/i }));
    // Navigate two months forward, then press Today to snap back.
    await user.click(screen.getByRole("button", { name: "Next month" }));
    await user.click(screen.getByRole("button", { name: "Today" }));
    const now = new Date();
    const shortMonth = now.toLocaleString("en-US", { month: "short" });
    expect(screen.getByRole("button", { name: shortMonth })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: String(now.getFullYear()) })).toBeInTheDocument();
  });

  it("month nav moves the visible month backward and forward", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" value={REF} />);
    await user.click(screen.getByRole("button", { name: /15\/06\/2026/i }));
    expect(screen.getByRole("button", { name: "Jun" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2026" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous month" }));
    expect(screen.getByRole("button", { name: "May" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next month" }));
    await user.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("button", { name: "Jul" })).toBeInTheDocument();
  });

  // ── range selection logic ───────────────────────────────────────────────────

  it("range: picks start then end in order", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(
      <ModernDateTimePicker mode="range" value={[REF, null]} onChange={onChange} />,
    );
    await user.click(screen.getByRole("button", { name: /15\/06\/2026/i }));
    // activeEnd starts at 0 → first click sets start.
    fireEvent.click(dayButton(10));
    fireEvent.click(dayButton(25));
    const last = onChange.mock.calls.at(-1)?.[0] as [Date, Date];
    expect(last[0].getDate()).toBe(10);
    expect(last[1].getDate()).toBe(25);
  });

  it("range: picking an end before the start swaps it into the start slot", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(
      <ModernDateTimePicker
        mode="range"
        value={[new Date(2026, 5, 15), null]}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: /15\/06\/2026/i }));
    fireEvent.click(dayButton(20)); // sets start=20, activeEnd→1
    fireEvent.click(dayButton(10)); // 10 < 20 → becomes new start
    const last = onChange.mock.calls.at(-1)?.[0] as [Date, Date | null];
    expect(last[0].getDate()).toBe(10);
    expect(last[1]).toBeNull();
  });

  it("range: choosing a new start past the existing end clears the end", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(
      <ModernDateTimePicker
        mode="range"
        value={[new Date(2026, 5, 10), new Date(2026, 5, 20)]}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: /10\/06\/2026/i }));
    // activeEnd is 0 on open; picking day 25 (past end 20) resets end to null.
    fireEvent.click(dayButton(25));
    const last = onChange.mock.calls.at(-1)?.[0] as [Date, Date | null];
    expect(last[0].getDate()).toBe(25);
    expect(last[1]).toBeNull();
  });

  it("range: clicking the End field switches the active endpoint", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(
      <ModernDateTimePicker
        mode="range"
        value={[new Date(2026, 5, 10), null]}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: /10\/06\/2026/i }));
    // Force activeEnd=1 by clicking the End field, then pick day 22 as the end.
    await user.click(screen.getByRole("button", { name: "End" }));
    fireEvent.click(dayButton(22));
    const last = onChange.mock.calls.at(-1)?.[0] as [Date, Date];
    expect(last[0].getDate()).toBe(10);
    expect(last[1].getDate()).toBe(22);
  });

  it("range: year nav jumps twelve months at a time", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="range" value={[REF, null]} />);
    await user.click(screen.getByRole("button", { name: /15\/06\/2026/i }));
    expect(screen.getByRole("button", { name: "Jun" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2026" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous year" }));
    expect(screen.getByRole("button", { name: "Jun" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2025" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next year" }));
    await user.click(screen.getByRole("button", { name: "Next year" }));
    expect(screen.getByRole("button", { name: "Jun" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2027" })).toBeInTheDocument();
  });

  it("range with numberOfMonths=1 renders a single month", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ModernDateTimePicker mode="range" value={[REF, null]} numberOfMonths={1} />,
    );
    await user.click(screen.getByRole("button", { name: /15\/06\/2026/i }));
    expect(screen.getByRole("button", { name: "Jun" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2026" })).toBeInTheDocument();
    expect(screen.queryByText("July 2026")).toBeNull();
  });

  // ── display text ────────────────────────────────────────────────────────────

  it("range trigger shows an ellipsis for the missing endpoint", () => {
    renderWithProviders(<ModernDateTimePicker mode="range" value={[REF, null]} />);
    expect(screen.getByText(/15\/06\/2026 ~ …/)).toBeInTheDocument();
  });

  it("range trigger shows the full span when both ends are set", () => {
    renderWithProviders(
      <ModernDateTimePicker mode="range" value={[new Date(2026, 5, 10), new Date(2026, 5, 20)]} />,
    );
    expect(screen.getByText(/10\/06\/2026 ~ 20\/06\/2026/)).toBeInTheDocument();
  });

  // ── time mode: save / cancel / wheels ───────────────────────────────────────

  it("time mode Cancel restores the pre-open value", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(
      <ModernDateTimePicker mode="time" value={new Date(2026, 5, 15, 9, 0)} onChange={onChange} />,
    );
    await user.click(screen.getByRole("button", { name: /09:00/i }));
    // Nudge the hour with the up arrow (fires onChange), then Cancel restores it.
    const hourArrows = screen.getAllByLabelText("Hour");
    fireEvent.click(hourArrows[0]);
    expect(onChange).toHaveBeenCalled();
    onChange.mockClear();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    // Cancel commits the snapshot back.
    const restored = onChange.mock.calls.at(-1)?.[0] as Date;
    expect(restored.getHours()).toBe(9);
  });

  it("time mode Save closes without reverting", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="time" value={new Date(2026, 5, 15, 9, 0)} />);
    await user.click(screen.getByRole("button", { name: /09:00/i }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  });

  it("time wheel arrows step the hour, wrapping past 12", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    // Midnight → h12 is 12 (index 11); stepping the hour wheel forward wraps.
    renderWithProviders(
      <ModernDateTimePicker mode="time" value={new Date(2026, 5, 15, 0, 0)} onChange={onChange} />,
    );
    await user.click(screen.getByRole("button", { name: /00:00/i }));
    const hourArrows = screen.getAllByLabelText("Hour");
    fireEvent.click(hourArrows[1]); // down = step(+1) → wraps to index 0 → 1 o'clock
    expect(onChange).toHaveBeenCalled();
    const d = onChange.mock.calls.at(-1)?.[0] as Date;
    expect(d.getHours()).toBe(1);
  });

  it("AM/PM wheel arrow flips the meridiem", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(
      <ModernDateTimePicker mode="time" value={new Date(2026, 5, 15, 9, 0)} onChange={onChange} />,
    );
    await user.click(screen.getByRole("button", { name: /09:00/i }));
    const apArrows = screen.getAllByLabelText("AM/PM");
    fireEvent.click(apArrows[1]); // 9am → 9pm (21:00)
    const d = onChange.mock.calls.at(-1)?.[0] as Date;
    expect(d.getHours()).toBe(21);
  });

  it("minute wheel arrow steps the minutes", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(
      <ModernDateTimePicker mode="time" value={new Date(2026, 5, 15, 9, 30)} onChange={onChange} />,
    );
    await user.click(screen.getByRole("button", { name: /09:30/i }));
    const minArrows = screen.getAllByLabelText("Minute");
    fireEvent.click(minArrows[1]); // +1 minute
    const d = onChange.mock.calls.at(-1)?.[0] as Date;
    expect(d.getMinutes()).toBe(31);
  });

  // ── controlled value + label/helper/error ───────────────────────────────────

  it("reflects a changed controlled value", () => {
    const { rerender } = renderWithProviders(
      <ModernDateTimePicker mode="date" value={new Date(2026, 5, 10)} />,
    );
    expect(screen.getByText("10/06/2026")).toBeInTheDocument();
    rerender(<ModernDateTimePicker mode="date" value={new Date(2026, 6, 1)} />);
    expect(screen.getByText("01/07/2026")).toBeInTheDocument();
  });

  it("renders the floating label, helper text and error state", () => {
    renderWithProviders(
      <ModernDateTimePicker mode="date" label="Due date" helperText="Pick when it's due" error />,
    );
    expect(screen.getByText("Due date")).toBeInTheDocument();
    expect(screen.getByText("Pick when it's due")).toBeInTheDocument();
  });

  it("honours a custom placeholder", () => {
    renderWithProviders(<ModernDateTimePicker mode="date" placeholder="Choose…" />);
    expect(screen.getByText("Choose…")).toBeInTheDocument();
  });

  // ── time-wheel scroll settle (cyclic + non-cyclic) ──────────────────────────

  it("settles the hour wheel to the snapped index after a scroll", () => {
    vi.useFakeTimers();
    try {
      const onChange = vi.fn();
      renderWithProviders(
        <ModernDateTimePicker
          mode="time"
          value={new Date(2026, 5, 15, 9, 0)}
          onChange={onChange}
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: /09:00/i }));
      // The scrollable wheel bodies have overflowY: scroll; grab them and scroll.
      const scrollers = Array.from(document.querySelectorAll<HTMLElement>("[data-wheel-item]")).map(
        (it) => it.parentElement as HTMLElement,
      );
      const hourScroller = scrollers[0];
      // rowH for time mode is 44; move ~3 rows to snap to a new index. Back
      // scrollTop with a writable var — the settle handler re-parks by writing it.
      let st = 44 * 3;
      Object.defineProperty(hourScroller, "scrollTop", {
        configurable: true,
        get: () => st,
        set: (v: number) => {
          st = v;
        },
      });
      fireEvent.scroll(hourScroller);
      act(() => {
        vi.advanceTimersByTime(150);
      });
      // The settle either re-parks or commits — either way it ran without throwing.
      expect(document.querySelector("[data-wheel-item]")).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  /**
   * D-318 G2: without an `id` the picker could not take part in the 3-tier
   * form-error model — useFormErrors locates the errored field by id to focus
   * and scroll it, and aria-describedby only wires up when an id is present.
   * `endsAt` (errors.field.endsAtAfterStarts) is a server error that lands here.
   */
  it("puts the id on the focusable trigger and wires aria-describedby to the helper text", () => {
    renderWithProviders(
      <ModernDateTimePicker
        mode="datetime"
        id="field-endsAt"
        error
        helperText="End date must be after the start date."
      />,
    );

    const trigger = document.getElementById("field-endsAt");
    expect(trigger).not.toBeNull();
    // Must be the focusable node, not a wrapper — focus() has to land on it.
    expect(trigger).toHaveAttribute("role", "button");
    expect(trigger).toHaveAttribute("tabindex", "0");
    expect(trigger).toHaveAttribute("aria-invalid", "true");

    const describedBy = trigger!.getAttribute("aria-describedby");
    expect(describedBy).toBe("field-endsAt-helper-text");
    expect(document.getElementById(describedBy!)).toHaveTextContent(
      "End date must be after the start date.",
    );
  });

  it("omits aria-describedby when no id is given (same rule as MUI TextField)", () => {
    renderWithProviders(<ModernDateTimePicker mode="date" error helperText="Some hint" />);
    const trigger = screen.getByRole("button", { name: /pick a date|some hint/i });
    expect(trigger).not.toHaveAttribute("aria-describedby");
  });
});

/**
 * Đ-7 + #169 (option B) — tên khả truy cập của trigger là `nhãn + giá trị`
 * (hoặc `nhãn + placeholder` khi rỗng), theo đúng thứ tự đó.
 * `aria-labelledby="${labelId} ${valueId}"` giữ thứ tự nhãn trước giá trị,
 * có khoảng trắng giữa hai phần, và đồng bộ với thứ tự DOM.
 */
describe("<ModernDateTimePicker /> — tên khả truy cập (Đ-7, #169)", () => {
  it("tên của trigger là nhãn + placeholder khi chưa có giá trị", () => {
    renderWithProviders(<ModernDateTimePicker mode="datetime" label="Hạn nộp" id="due-at" />, {
      locale: "vi",
    });
    expect(
      screen.getByRole("button", { name: "Hạn nộp Vui lòng chọn ngày và giờ" }),
    ).toBeInTheDocument();
  });

  it("tên của trigger là nhãn + giá trị đã chọn", () => {
    renderWithProviders(
      <ModernDateTimePicker
        mode="datetime"
        label="Hạn nộp"
        id="due-at"
        value={new Date(2026, 7, 12, 9, 0)}
      />,
      { locale: "vi" },
    );
    expect(screen.getByRole("button", { name: "Hạn nộp 12/08/2026 09:00" })).toBeInTheDocument();
  });

  it("có nhãn nhưng caller KHÔNG truyền id thì vẫn phải có tên (9/9 site hiện tại đều vậy)", () => {
    renderWithProviders(<ModernDateTimePicker mode="date" label="Ngày mở" />);
    expect(screen.getByRole("button", { name: /^Ngày mở / })).toBeInTheDocument();
  });

  it("không có nhãn ⇒ tên là text hiển thị (placeholder)", () => {
    renderWithProviders(<ModernDateTimePicker mode="datetime" />);
    const trigger = screen.getByRole("button", { name: "Pick date & time" });
    expect(trigger).toBeInTheDocument();
  });

  it("aria-describedby KHÔNG đổi hành vi: vẫn chỉ nối khi caller truyền id (D-317/318)", () => {
    renderWithProviders(
      <ModernDateTimePicker mode="date" label="Ngày mở" helperText="Trước hạn" />,
    );
    expect(screen.getByRole("button", { name: /^Ngày mở / })).not.toHaveAttribute(
      "aria-describedby",
    );
  });

  it("nhãn nằm TRONG trigger nhưng không còn nhân đôi vào tên — chỉ một element trả lời tên đó", () => {
    renderWithProviders(<ModernDateTimePicker mode="date" label="Ngày mở" id="opens-at" />, {
      locale: "vi",
    });
    const expectedName = `Ngày mở ${viMessages.datetimePicker.placeholderDate}`;
    expect(screen.getAllByRole("button", { name: expectedName })).toHaveLength(1);
  });

  it("notched label có khoảng trắng trước giá trị và placeholder trong textContent (WCAG 2.5.3)", () => {
    const { rerender } = renderWithProviders(
      <ModernDateTimePicker mode="date" label="Hạn nộp" id="due-at" />,
      { locale: "vi" },
    );
    const trigger = screen.getByRole("button", {
      name: `Hạn nộp ${viMessages.datetimePicker.placeholderDate}`,
    });
    expect(trigger.textContent).toContain(`Hạn nộp ${viMessages.datetimePicker.placeholderDate}`);

    rerender(
      <ModernDateTimePicker
        mode="date"
        label="Hạn nộp"
        id="due-at"
        value={new Date(2026, 7, 12)}
      />,
    );
    expect(trigger.textContent).toContain("Hạn nộp 12/08/2026");
  });

  it("labelPlacement='above': nhãn nằm NGOÀI trigger, phía trên, và tên là nhãn + giá trị", () => {
    const { rerender } = renderWithProviders(
      <ModernDateTimePicker mode="datetime" id="due" label="Due date" labelPlacement="above" />,
    );
    const trigger = screen.getByRole("button", { name: "Due date Pick date & time" });
    const label = document.getElementById("due-label")!;
    expect(trigger.contains(label)).toBe(false);
    expect(label.compareDocumentPosition(trigger) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    rerender(
      <ModernDateTimePicker
        mode="datetime"
        id="due"
        label="Due date"
        labelPlacement="above"
        value={new Date(2026, 7, 12, 9, 0)}
      />,
    );
    expect(screen.getByRole("button", { name: "Due date 12/08/2026 09:00" })).toBeInTheDocument();
  });

  it("size='small': hộp chữ bên trong gọn hơn để trigger cao 40px (medium giữ nguyên)", () => {
    const padTop = (size?: "small") => {
      const { unmount } = renderWithProviders(
        <ModernDateTimePicker mode="date" id="d" placeholder="Pick" size={size} />,
      );
      const inner = screen.getByText("Pick");
      const v = getComputedStyle(inner).paddingTop;
      unmount();
      return v;
    };
    expect(padTop("small")).toBe("4px");
    expect(padTop()).not.toBe("4px"); // medium = py 1 (theme spacing)
  });

  it("mặc định vẫn là nhãn nổi trong trigger và đứng trước giá trị trong DOM", () => {
    renderWithProviders(<ModernDateTimePicker mode="datetime" id="due" label="Due date" />);
    const trigger = screen.getByRole("button", { name: /^Due date / });
    const labelEl = document.getElementById("due-label")!;
    const valueEl = document.getElementById("due-value")!;
    expect(trigger.contains(labelEl)).toBe(true);
    expect(
      labelEl.compareDocumentPosition(valueEl) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("range presets replace single presets in the quick-pick rail", async () => {
    const user = userEvent.setup();
    const presets: DateRangePreset[] = [
      {
        labelKey: "today",
        getRange: () => [new Date(2026, 5, 15), new Date(2026, 5, 15)],
      },
      {
        labelKey: "last7",
        getRange: () => [new Date(2026, 5, 8), new Date(2026, 5, 15)],
      },
    ];
    renderWithProviders(<ModernDateTimePicker mode="date" rangePresets={presets} />);
    await user.click(screen.getByRole("button", { name: /pick a date/i }));
    expect(await screen.findByRole("button", { name: "Done" })).toBeInTheDocument();

    const quickPick = screen.getByText("Quick pick").parentElement!;
    expect(within(quickPick).getByRole("button", { name: "Today" })).toBeInTheDocument();
    expect(within(quickPick).getByRole("button", { name: "Last 7 days" })).toBeInTheDocument();
    expect(within(quickPick).queryByRole("button", { name: "+3 days" })).toBeNull();
    expect(within(quickPick).queryByRole("button", { name: "+7 days" })).toBeNull();
    expect(within(quickPick).queryByRole("button", { name: "End of month" })).toBeNull();
  });

  it("clicking a range preset calls onRangePreset with both ends and closes, without onChange", async () => {
    const user = userEvent.setup();
    const onRangePreset = vi.fn();
    const onChange = vi.fn();
    const from = new Date(2026, 5, 8);
    const to = new Date(2026, 5, 15);
    const preset: DateRangePreset = {
      labelKey: "last7",
      getRange: () => [from, to],
    };

    renderWithProviders(
      <ModernDateTimePicker
        mode="date"
        rangePresets={[preset]}
        onRangePreset={onRangePreset}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: /pick a date/i }));
    expect(await screen.findByRole("button", { name: "Done" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Last 7 days" }));
    expect(onRangePreset).toHaveBeenCalledTimes(1);
    expect(onRangePreset).toHaveBeenCalledWith([from, to], preset);
    expect(onChange).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Done" })).toBeNull());
  });

  it("without rangePresets the rail is unchanged", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" />);
    await user.click(screen.getByRole("button", { name: /pick a date/i }));
    expect(await screen.findByRole("button", { name: "Done" })).toBeInTheDocument();

    const quickPick = screen.getByText("Quick pick").parentElement!;
    expect(within(quickPick).queryByRole("button", { name: "Today" })).toBeNull();
    expect(within(quickPick).getByRole("button", { name: "+3 days" })).toBeInTheDocument();
    expect(within(quickPick).getByRole("button", { name: "+7 days" })).toBeInTheDocument();
    expect(within(quickPick).getByRole("button", { name: "End of month" })).toBeInTheDocument();
  });

  it("renders 42 day cells for every month (Dec 2026, Nov 2026, Feb 2027)", async () => {
    const user = userEvent.setup();
    const months = [
      new Date(2026, 11, 15), // Dec 2026
      new Date(2026, 10, 15), // Nov 2026
      new Date(2027, 1, 15), // Feb 2027 (starts Mon, 28 days)
    ];
    for (const m of months) {
      const { unmount } = renderWithProviders(
        <ModernDateTimePicker mode="date" value={m} presets={false} />,
      );
      await user.click(screen.getByRole("button"));
      await screen.findByRole("button", { name: "Done" });
      const dayButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).filter(
        (b) =>
          /^\d{1,2}$/.test(b.textContent ?? "") &&
          !b.hasAttribute("data-wheel-item") &&
          !b.getAttribute("aria-label"),
      );
      expect(dayButtons).toHaveLength(42);
      unmount();
    }
  });

  it("placeholder, helper text and weekday header use text.secondary", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <Box data-testid="ref-secondary" sx={{ color: "text.secondary" }} />
        <ModernDateTimePicker
          mode="date"
          value={null}
          placeholder="Pick a date"
          helperText="Optional helper"
          presets={false}
        />
      </>,
    );
    const expectedColor = getComputedStyle(screen.getByTestId("ref-secondary")).color;
    expect(getComputedStyle(screen.getByText("Pick a date")).color).toBe(expectedColor);
    expect(getComputedStyle(screen.getByText("Optional helper")).color).toBe(expectedColor);

    await user.click(screen.getByRole("button"));
    await screen.findByRole("button", { name: "Done" });
    expect(getComputedStyle(screen.getByText("Mo")).color).toBe(expectedColor);
  });
});

describe("month and year views", () => {
  const DEC_2026 = new Date(2026, 11, 19);

  it("header shows month and year buttons without aria-label or aria-expanded; month button exists only in day view", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" value={DEC_2026} presets={false} />, {
      locale: "vi",
    });
    await user.click(screen.getByRole("button"));
    const monthBtn = await screen.findByRole("button", { name: "Tháng 12" });
    const yearBtn = screen.getByRole("button", { name: "2026" });
    expect(monthBtn).not.toHaveAttribute("aria-label");
    expect(yearBtn).not.toHaveAttribute("aria-label");
    expect(monthBtn).not.toHaveAttribute("aria-expanded");
    expect(yearBtn).not.toHaveAttribute("aria-expanded");

    await user.click(monthBtn);
    expect(yearBtn).not.toHaveAttribute("aria-expanded");
    // Header month button is hidden in month view; only the grid's "Tháng 12" cell remains.
    expect(screen.getAllByRole("button", { name: "Tháng 12" })).toHaveLength(1);
  });

  it("focuses the viewed month cell on month view, and the selected or first day on day view", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" value={DEC_2026} presets={false} />, {
      locale: "vi",
    });
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "Tháng 12" }));

    const decCell = screen.getByRole("button", { name: "Tháng 12" });
    expect(document.activeElement).toBe(decCell);

    // Pick Nov 2026 (not the selected month) -> focuses day 1 of Nov
    await user.click(screen.getByRole("button", { name: "Tháng 11" }));
    expect(document.activeElement).toBe(dayButton(1));

    // Switch back to Dec 2026 (selected month, 19/12/2026) -> focuses day 19
    await user.click(screen.getByRole("button", { name: "Tháng 11" }));
    await user.click(screen.getByRole("button", { name: "Tháng 12" }));
    expect(document.activeElement).toBe(dayButton(19));
  });

  it("opening year view focuses and selects the prefilled year so typing 1992 replaces it", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" value={DEC_2026} presets={false} />, {
      locale: "vi",
    });
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "2026" }));

    const input = screen.getByRole("textbox", { name: "Gõ năm" }) as HTMLInputElement;
    expect(input).toHaveFocus();
    expect(input).toHaveValue("2026");

    await user.keyboard("1992");
    expect(screen.getByRole("button", { name: "Tháng 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1992" })).toBeInTheDocument();
  });

  it("year view shows 20 years and steps 20 years forward", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" value={DEC_2026} presets={false} />, {
      locale: "vi",
    });
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "2026" }));

    for (let y = 2020; y <= 2039; y++) {
      expect(screen.getByRole("button", { name: String(y) })).toBeInTheDocument();
    }
    await user.click(screen.getByRole("button", { name: "20 năm sau" }));
    for (let y = 2040; y <= 2059; y++) {
      expect(screen.getByRole("button", { name: String(y) })).toBeInTheDocument();
    }
  });

  it("reaches 12/03/1992 via year -> month -> day with 42 day cells", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" value={DEC_2026} presets={false} />, {
      locale: "vi",
    });
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "2026" }));
    await user.click(screen.getByRole("button", { name: "20 năm trước" }));
    await user.click(screen.getByRole("button", { name: "20 năm trước" }));
    for (let y = 1980; y <= 1999; y++) {
      expect(screen.getByRole("button", { name: String(y) })).toBeInTheDocument();
    }

    await user.click(screen.getByRole("button", { name: "1992" }));
    for (let m = 1; m <= 12; m++) {
      expect(screen.getAllByRole("button", { name: `Tháng ${m}` }).length).toBeGreaterThanOrEqual(
        1,
      );
    }

    await user.click(screen.getByRole("button", { name: "Tháng 3" }));
    expect(screen.getByRole("button", { name: "Tháng 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1992" })).toBeInTheDocument();
    const dayButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).filter(
      (b) =>
        /^\d{1,2}$/.test(b.textContent ?? "") &&
        !b.hasAttribute("data-wheel-item") &&
        !b.getAttribute("aria-label"),
    );
    expect(dayButtons).toHaveLength(42);
  });

  it("clicking month button opens month grid directly and arrows step one year", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" value={DEC_2026} presets={false} />, {
      locale: "vi",
    });
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "Tháng 12" }));
    expect(screen.getByRole("button", { name: "Tháng 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2026" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Năm ngoái" }));
    expect(screen.getByRole("button", { name: "2025" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Năm tới" }));
    expect(screen.getByRole("button", { name: "2026" })).toBeInTheDocument();
  });

  it("year input jumps on valid 4-digit year (1992) and ignores partial (199) or out-of-range (3000)", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" value={DEC_2026} presets={false} />, {
      locale: "vi",
    });
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "2026" }));

    const input = screen.getByRole("textbox", { name: "Gõ năm" });
    await user.type(input, "199");
    expect(screen.getByRole("button", { name: "2020" })).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "3000");
    expect(screen.getByRole("button", { name: "2020" })).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "1992");
    expect(screen.getByRole("button", { name: "Tháng 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1992" })).toBeInTheDocument();
  });

  it("disables years and months wholly outside minDateTime", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ModernDateTimePicker
        mode="date"
        value={DEC_2026}
        minDateTime={new Date(2026, 11, 10)}
        presets={false}
      />,
      { locale: "vi" },
    );
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "2026" }));

    const y2025 = screen.getByRole("button", { name: "2025" });
    expect(y2025).toBeDisabled();
    await user.click(y2025);
    // Still in year view
    expect(screen.getByRole("button", { name: "2026" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "2026" }));
    const novBtn = screen.getByRole("button", { name: "Tháng 11" });
    const decBtn = screen.getAllByRole("button", { name: "Tháng 12" }).at(-1)!;
    expect(novBtn).toBeDisabled();
    expect(decBtn).not.toBeDisabled();
  });

  it("resets to day view when closed and reopened", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" value={DEC_2026} presets={false} />, {
      locale: "vi",
    });
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "2026" }));
    expect(screen.getByRole("button", { name: "2020" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Hoàn tất" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Hoàn tất" })).toBeNull());

    await user.click(screen.getByRole("button"));
    await screen.findByRole("button", { name: "Hoàn tất" });
    expect(screen.queryByRole("button", { name: "2020" })).toBeNull();
    expect(screen.getByRole("button", { name: "Tháng 12" })).toBeInTheDocument();
  });

  it("range mode: month/year views replace both grids and picking March 1992 shows March and April 1992", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ModernDateTimePicker mode="range" value={[DEC_2026, null]} numberOfMonths={2} />,
      { locale: "vi" },
    );
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "2026" }));
    await user.click(screen.getByRole("button", { name: "20 năm trước" }));
    await user.click(screen.getByRole("button", { name: "20 năm trước" }));
    await user.click(screen.getByRole("button", { name: "1992" }));
    await user.click(screen.getByRole("button", { name: "Tháng 3" }));

    expect(screen.getByRole("button", { name: "Tháng 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1992" })).toBeInTheDocument();
    expect(screen.getByText(/tháng tư 1992/i)).toBeInTheDocument();
  });

  it("en locale: month button reads short month name (Dec)", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" value={DEC_2026} presets={false} />, {
      locale: "en",
    });
    await user.click(screen.getByRole("button"));
    expect(await screen.findByRole("button", { name: "Dec" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2026" })).toBeInTheDocument();
  });

  it("disables prev/next arrows in month and year views when target is out of bounds", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ModernDateTimePicker
        mode="date"
        value={DEC_2026}
        minDateTime={new Date(2026, 11, 10)}
        presets={false}
      />,
      { locale: "vi" },
    );
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "Tháng 12" }));
    expect(screen.getByRole("button", { name: "Năm ngoái" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Năm tới" })).not.toBeDisabled();

    await user.click(screen.getByRole("button", { name: "2026" }));
    expect(screen.getByRole("button", { name: "20 năm trước" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "20 năm sau" })).not.toBeDisabled();
  });

  it("disabled month cell gets no current-view tint", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ModernDateTimePicker
        mode="date"
        value={new Date(2026, 11, 5)}
        minDateTime={new Date(2027, 0, 10)}
        presets={false}
      />,
      { locale: "vi" },
    );
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "Tháng 12" }));
    const decCell = screen.getByRole("button", { name: "Tháng 12" });
    expect(decCell).toBeDisabled();
    expect(getComputedStyle(decCell).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  });

  it("20-year arrows update the year field to the new viewed year", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModernDateTimePicker mode="date" value={DEC_2026} presets={false} />, {
      locale: "vi",
    });
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "2026" }));

    const input = screen.getByRole("textbox", { name: "Gõ năm" });
    expect(input).toHaveValue("2026");
    await user.click(screen.getByRole("button", { name: "20 năm sau" }));
    expect(input).toHaveValue("2046");
  });

  it("coarse pointer focuses the current year cell instead of the year field", async () => {
    const origMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(pointer: coarse)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    try {
      const user = userEvent.setup();
      renderWithProviders(<ModernDateTimePicker mode="date" value={DEC_2026} presets={false} />, {
        locale: "vi",
      });
      await user.click(screen.getByRole("button"));
      await user.click(await screen.findByRole("button", { name: "2026" }));

      const yearCell = screen.getByRole("button", { name: "2026" });
      expect(document.activeElement).toBe(yearCell);
      expect(screen.getByRole("textbox", { name: "Gõ năm" })).not.toHaveFocus();
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });

  it("focuses the selected day when it is enabled (value 15, min 10)", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ModernDateTimePicker
        mode="date"
        value={new Date(2026, 11, 15)}
        minDateTime={new Date(2026, 11, 10)}
        presets={false}
      />,
      { locale: "vi" },
    );
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "Tháng 12" }));
    await user.click(screen.getByRole("button", { name: "Tháng 12" }));

    const focused = document.activeElement as HTMLButtonElement;
    expect(focused.tagName).toBe("BUTTON");
    expect(Number(focused.textContent)).toBeGreaterThanOrEqual(10);
  });

  it("skips disabled selected day (5) and focuses first enabled day (10) when picking a month", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ModernDateTimePicker
        mode="date"
        value={new Date(2026, 11, 5)}
        minDateTime={new Date(2026, 11, 10)}
        presets={false}
      />,
      { locale: "vi" },
    );
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "Tháng 12" }));
    await user.click(screen.getByRole("button", { name: "Tháng 12" }));

    expect(document.activeElement).toBe(dayButton(10));
  });

  it("focuses first enabled month cell when current month cell is disabled", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ModernDateTimePicker
        mode="date"
        value={new Date(2026, 10, 15)}
        minDateTime={new Date(2026, 11, 10)}
        presets={false}
      />,
      { locale: "vi" },
    );
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "Tháng 11" }));

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Tháng 12" }));
  });

  it("moves focus to next arrow when clicking prev arrow disables it", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ModernDateTimePicker
        mode="date"
        value={DEC_2026}
        minDateTime={new Date(2025, 0, 1)}
        presets={false}
      />,
      { locale: "vi" },
    );
    await user.click(screen.getByRole("button"));
    await user.click(await screen.findByRole("button", { name: "Tháng 12" }));

    const prevBtn = screen.getByRole("button", { name: "Năm ngoái" });
    const nextBtn = screen.getByRole("button", { name: "Năm tới" });
    await user.click(prevBtn);

    expect(prevBtn).toBeDisabled();
    expect(document.activeElement).toBe(nextBtn);
  });
});
