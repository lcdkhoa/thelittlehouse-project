import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState, type ComponentProps } from "react";
import { fn } from "storybook/test";
import ModernFilter, { type FilterGroup, type FilterValues } from ".";

const SAMPLE_CONFIG: FilterGroup[] = [
  {
    name: "status",
    label: "Trạng thái",
    type: "single",
    options: [
      { value: "active", label: "Đang mở" },
      { value: "draft", label: "Bản nháp" },
      { value: "archived", label: "Đã lưu trữ" },
    ],
  },
  {
    name: "subject",
    label: "Môn học",
    type: "multiselect",
    searchable: true,
    options: [
      { value: "math", label: "Toán học" },
      { value: "lit", label: "Ngữ văn" },
      { value: "eng", label: "Tiếng Anh" },
      { value: "phy", label: "Vật lý" },
    ],
  },
  {
    name: "createdAt",
    label: "Ngày tạo",
    type: "dateRange",
    presets: true,
  },
];

function FilterDemo(args: ComponentProps<typeof ModernFilter>) {
  const [value, setValue] = useState<FilterValues>(args.value);
  return (
    <ModernFilter
      {...args}
      value={value}
      onApply={(next) => {
        setValue(next);
        args.onApply(next);
      }}
    />
  );
}

const meta = {
  title: "Inputs/ModernFilter",
  component: ModernFilter,
  args: {
    config: SAMPLE_CONFIG,
    value: {},
    onApply: fn(),
  },
  render: (args) => <FilterDemo {...args} />,
} satisfies Meta<typeof ModernFilter>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default filter popover trigger with single-select, searchable multi-select, and date-range groups. */
export const Playground: Story = {};

/** Use when filters are already applied so the trigger displays the active count badge. */
export const WithActiveFilters: Story = {
  args: {
    value: { status: ["active"], subject: ["math", "eng"] },
  },
};

/** Use when the trigger button needs a domain-specific label instead of the default text. */
export const CustomLabel: Story = {
  args: {
    label: "Lọc danh sách",
  },
};
