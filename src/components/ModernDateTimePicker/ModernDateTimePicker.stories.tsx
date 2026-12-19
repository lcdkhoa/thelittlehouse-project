import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, useState, type ComponentProps } from "react";
import { fn } from "storybook/test";
import ModernDateTimePicker, { type DateTimePickerValue } from ".";

const FIXED_DATETIME = new Date(2026, 11, 9, 9, 30);
const FIXED_RANGE: [Date, Date] = [new Date(2026, 11, 1, 0, 0), new Date(2026, 11, 15, 23, 59)];

function DateTimePickerDemo(args: ComponentProps<typeof ModernDateTimePicker>) {
  const [val, setVal] = useState<DateTimePickerValue>(
    args.value ?? (args.mode === "range" ? [null, null] : null),
  );
  useEffect(() => {
    setVal(args.value ?? (args.mode === "range" ? [null, null] : null));
  }, [args.value, args.mode]);
  return (
    <ModernDateTimePicker
      {...args}
      value={val}
      onChange={(next) => {
        setVal(next);
        args.onChange?.(next);
      }}
    />
  );
}

const meta = {
  title: "Inputs/ModernDateTimePicker",
  component: ModernDateTimePicker,
  args: {
    id: "due-date",
    mode: "datetime",
    label: "Hạn nộp bài",
    value: FIXED_DATETIME,
    presets: false,
    onChange: fn(),
  },
  argTypes: {
    mode: { control: "select", options: ["datetime", "date", "time", "range"] },
    labelPlacement: { control: "inline-radio", options: ["notched", "above"] },
    size: { control: "inline-radio", options: ["small", "medium"] },
  },
  render: (args) => <DateTimePickerDemo {...args} />,
} satisfies Meta<typeof ModernDateTimePicker>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default date-and-time picker for scheduling deadlines and course events. */
export const Playground: Story = {};

/** Use when both calendar date and clock time are required (e.g. assignment due date). */
export const DateTimeMode: Story = {
  args: { id: "dt-mode", mode: "datetime", label: "Ngày và giờ mở bài", value: FIXED_DATETIME },
};

/** Use when only a calendar day is needed without a time component. */
export const DateMode: Story = {
  args: { id: "date-mode", mode: "date", label: "Ngày khai giảng", value: FIXED_DATETIME },
};

/** Use when only a clock time (hour and minute) is needed. */
export const TimeMode: Story = {
  args: { id: "time-mode", mode: "time", label: "Giờ bắt đầu", value: FIXED_DATETIME },
};

/** Use when selecting a start and end date span (e.g. reporting period or availability window). */
export const RangeMode: Story = {
  args: { id: "range-mode", mode: "range", label: "Khoảng thời gian", value: FIXED_RANGE },
};

/** Use in authoring forms to align the label above the box with ModernTextField. */
export const LabelAbove: Story = {
  args: { id: "dt-above", labelPlacement: "above", label: "Hạn nộp bài", value: FIXED_DATETIME },
};

/** Use in compact toolbars or dense filter rows. */
export const Small: Story = {
  args: { id: "dt-small", size: "small", label: "Hạn nộp", value: FIXED_DATETIME },
};

/** Use for Tier 1 field-owned validation errors (D-317→D-324): red border and helper text. */
export const FieldError: Story = {
  args: {
    id: "dt-error",
    error: true,
    value: null,
    helperText: "Hạn nộp phải sau ngày mở khoá học",
  },
};

/** Use when the schedule field is read-only or locked by permissions. */
export const Disabled: Story = {
  args: { id: "dt-disabled", disabled: true, value: FIXED_DATETIME },
};

/** Use when the date is far from today (birth dates): the year view reaches any year fast. */
export const BirthDate: Story = {
  args: { id: "dt-birth-date", mode: "date", label: "Ngày sinh", presets: false, value: null },
};
