import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState, type ComponentProps } from "react";
import { fn } from "storybook/test";
import { GearIcon, MegaphoneIcon, UsersIcon } from "@/components/icons";
import ModernTabs from ".";

const BASIC_ITEMS = [
  { value: "announcements", label: "Thông báo" },
  { value: "members", label: "Học sinh" },
  { value: "settings", label: "Cài đặt" },
];

function TabsDemo(args: ComponentProps<typeof ModernTabs<string>>) {
  const [value, setValue] = useState(args.value);
  return (
    <ModernTabs
      {...args}
      value={value}
      onChange={(next) => {
        setValue(next);
        args.onChange(next);
      }}
    />
  );
}

const meta = {
  title: "Navigation/ModernTabs",
  component: ModernTabs<string>,
  args: {
    items: BASIC_ITEMS,
    value: "announcements",
    onChange: fn(),
    ariaLabel: "Khu vực lớp học",
  },
  render: (args) => <TabsDemo {...args} />,
} satisfies Meta<typeof ModernTabs<string>>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default segmented-pill tabs for switching between sibling views. */
export const Playground: Story = {};

/** Use when leading icons help learners or teachers scan tab categories quickly. */
export const WithIcons: Story = {
  args: {
    items: [
      { value: "announcements", label: "Thông báo", icon: <MegaphoneIcon size={16} /> },
      { value: "members", label: "Đồng giảng viên", icon: <UsersIcon size={16} /> },
      { value: "settings", label: "Cài đặt", icon: <GearIcon size={16} /> },
    ],
  },
};

/** Use when tabs should stretch evenly across the full width of a panel or card. */
export const FullWidthMedium: Story = {
  args: {
    fullWidth: true,
    size: "medium",
  },
};

/** Use when a section is temporarily locked or unavailable to the current user. */
export const WithDisabledTab: Story = {
  args: {
    items: [
      { value: "announcements", label: "Thông báo" },
      { value: "members", label: "Học sinh" },
      { value: "settings", label: "Cài đặt (Khoá)", disabled: true },
    ],
  },
};
