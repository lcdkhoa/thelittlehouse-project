import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState, type ComponentProps } from "react";
import { fn } from "storybook/test";
import ModernToggle from ".";

function ToggleDemo(args: ComponentProps<typeof ModernToggle>) {
  const [checked, setChecked] = useState(args.checked ?? false);
  return (
    <ModernToggle
      {...args}
      checked={checked}
      onChange={(event, next) => {
        setChecked(next);
        args.onChange?.(event, next);
      }}
    />
  );
}

const meta = {
  title: "Inputs/ModernToggle",
  component: ModernToggle,
  args: {
    label: "Cho phép học thử bài đầu",
    size: "medium",
    checked: false,
    disabled: false,
    onChange: fn(),
  },
  argTypes: {
    size: { control: "inline-radio", options: ["small", "medium"] },
    labelPlacement: { control: "select", options: ["end", "start", "top", "bottom"] },
  },
  render: (args) => <ToggleDemo {...args} />,
} satisfies Meta<typeof ModernToggle>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default labelled switch for binary settings and feature flags. */
export const Playground: Story = {};

/** Use to represent an active or enabled setting. */
export const Checked: Story = {
  args: { label: "Công khai khoá học", checked: true },
};

/** Use to represent an inactive or disabled setting. */
export const Unchecked: Story = {
  args: { label: "Ẩn điểm số khỏi bảng xếp hạng", checked: false },
};

/** Use in dense table rows or compact configuration panels. */
export const Small: Story = {
  args: { label: "Tự động chấm điểm", size: "small", checked: true },
};

/** Use when the label should sit to the left of the switch (e.g. right-aligned settings). */
export const LabelStart: Story = {
  args: { label: "Nhận thông báo qua email", labelPlacement: "start", checked: true },
};

/** Use when a setting is locked by plan entitlements or permissions while off. */
export const Disabled: Story = {
  args: { label: "Khoá tính năng theo gói", disabled: true, checked: false },
};

/** Use when a setting is enforced and cannot be turned off by the user. */
export const DisabledChecked: Story = {
  args: { label: "Bắt buộc xác thực email", disabled: true, checked: true },
};

/** Use in matrix cells where the column header already provides the label. */
export const Bare: Story = {
  args: {
    label: undefined,
    width: 64,
    checked: true,
    slotProps: { input: { "aria-label": "Bật tính năng" } },
  },
};
