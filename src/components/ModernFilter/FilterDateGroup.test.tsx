import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import FilterDateGroup from "./FilterDateGroup";
import type { FilterGroup } from "./types";

vi.mock("@/components/ModernDateTimePicker", () => {
  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fmt = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

  function MockDateTimePicker({
    id,
    label,
    placeholder,
    value,
    onChange,
    onRangePreset,
    rangePresets,
    minDateTime,
    maxDateTime,
  }: {
    id?: string;
    label?: string;
    placeholder?: string;
    value?: Date | null;
    onChange?: (value: Date | null) => void;
    onRangePreset?: (
      range: [Date, Date | null],
      preset: { labelKey: string; getRange: () => [Date, Date | null] },
    ) => void;
    rangePresets?: { labelKey: string; getRange: () => [Date, Date | null] }[];
    minDateTime?: Date | null;
    maxDateTime?: Date | null;
  }) {
    const [open, setOpen] = useState(false);
    // Lịch mock luôn mở ở tháng hiện tại để test khoá được nút của "hôm nay"
    // bất kể suite chạy vào ngày nào.
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const days = Array.from(
      { length: daysInMonth },
      (_, index) => new Date(now.getFullYear(), now.getMonth(), index + 1),
    );
    const isDisabled = (day: Date) =>
      (maxDateTime ? day.getTime() > maxDateTime.getTime() : false) ||
      (minDateTime ? day.getTime() < minDateTime.getTime() : false);

    return (
      <div>
        <span>{label}</span>
        <span data-testid={id}>{value ? fmt(value) : (placeholder ?? "")}</span>
        <button type="button" aria-label={`clear-${id}`} onClick={() => onChange?.(null)}>
          clear
        </button>
        <button
          type="button"
          aria-label={`pick-${id}`}
          onClick={() => onChange?.(new Date(2026, 6, 15))}
        >
          pick
        </button>
        <button type="button" aria-label={`open-${id}`} onClick={() => setOpen((prev) => !prev)}>
          open
        </button>
        {open && (
          <div>
            {days.map((day) => (
              <button
                key={iso(day)}
                type="button"
                aria-label={iso(day)}
                disabled={isDisabled(day)}
                onClick={() => onChange?.(day)}
              >
                {day.getDate()}
              </button>
            ))}
          </div>
        )}
        {rangePresets?.map((preset) => (
          <button
            key={preset.labelKey}
            type="button"
            onClick={() => onRangePreset?.([new Date(2026, 6, 1), null], preset)}
          >
            {preset.labelKey}
          </button>
        ))}
      </div>
    );
  }

  return { default: MockDateTimePicker };
});

const GROUP: FilterGroup = { name: "created", label: "Thời gian", type: "dateRange" };

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dmy = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

function Harness({
  initial,
  onChange,
}: {
  initial: string[];
  onChange?: (next: string[]) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <FilterDateGroup
      group={GROUP}
      value={value}
      onChange={(next) => {
        onChange?.(next);
        setValue(next);
      }}
    />
  );
}

describe("FilterDateGroup", () => {
  it("range preset fills both fields and stores the token", async () => {
    renderWithProviders(<Harness initial={[]} />, { locale: "vi" });
    await userEvent.click(screen.getAllByRole("button", { name: "today" })[0]);
    const today = dmy(new Date());
    expect(screen.getByTestId("created-from")).toHaveTextContent(today);
    expect(screen.getByTestId("created-to")).toHaveTextContent(today);
    expect(screen.getByText("Hôm nay")).toBeInTheDocument();
  });

  it("editing a field switches to custom", async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterDateGroup group={GROUP} value={["7days"]} onChange={onChange} />, {
      locale: "vi",
    });
    await userEvent.click(screen.getByRole("button", { name: "pick-created-from" }));
    expect(onChange).toHaveBeenCalled();
    expect(onChange.mock.calls[0][0][0]).toBe("custom");
  });

  it("clearing both removes the group", async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <Harness initial={["custom", "2026-07-01", "2026-07-31"]} onChange={onChange} />,
      { locale: "vi" },
    );
    await userEvent.click(screen.getByRole("button", { name: "clear-created-from" }));
    await userEvent.click(screen.getByRole("button", { name: "clear-created-to" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('old URL value ["7days"] renders both dates', () => {
    renderWithProviders(<FilterDateGroup group={GROUP} value={["7days"]} onChange={vi.fn()} />, {
      locale: "vi",
    });
    const now = new Date();
    const from = new Date(now);
    from.setDate(now.getDate() - 7);
    expect(screen.getByTestId("created-from")).toHaveTextContent(dmy(from));
    expect(screen.getByTestId("created-to")).toHaveTextContent(dmy(now));
    expect(screen.getByText("7 ngày qua")).toBeInTheDocument();
  });

  it("the From field cannot pick a day after To", async () => {
    const today = new Date();
    const from = new Date(today);
    from.setDate(today.getDate() - 3);
    const to = new Date(today);
    to.setDate(today.getDate() - 2);
    const value = ["custom", ymd(from), ymd(to)];
    renderWithProviders(<FilterDateGroup group={GROUP} value={value} onChange={vi.fn()} />, {
      locale: "vi",
    });
    await userEvent.click(screen.getByRole("button", { name: "open-created-from" }));
    expect(screen.getByRole("button", { name: ymd(today) })).toBeDisabled();
  });

  it("empty fields show the short date placeholder", () => {
    renderWithProviders(<Harness initial={[]} />, { locale: "vi" });
    expect(screen.getAllByText("dd/mm/yyyy")).toHaveLength(2);
  });

  it("the To field cannot pick a day before From", async () => {
    const now = new Date();
    const beforeFrom = new Date(now.getFullYear(), now.getMonth(), 1);
    const from = new Date(now.getFullYear(), now.getMonth(), 5);
    const to = new Date(now.getFullYear(), now.getMonth(), 10);
    const value = ["custom", ymd(from), ymd(to)];
    renderWithProviders(<FilterDateGroup group={GROUP} value={value} onChange={vi.fn()} />, {
      locale: "vi",
    });
    await userEvent.click(screen.getByRole("button", { name: "open-created-to" }));
    expect(screen.getByRole("button", { name: ymd(beforeFrom) })).toBeDisabled();
  });

  it("range preset from the To field also stores the token", async () => {
    renderWithProviders(<Harness initial={[]} />, { locale: "vi" });
    const toPreset = screen.getAllByRole("button", { name: "today" })[1];
    await userEvent.click(toPreset);
    const today = dmy(new Date());
    expect(screen.getByTestId("created-from")).toHaveTextContent(today);
    expect(screen.getByTestId("created-to")).toHaveTextContent(today);
    expect(screen.getByText("Hôm nay")).toBeInTheDocument();
  });
});
