import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState, type ComponentProps } from "react";
import { fn } from "storybook/test";
import ModernSearchBar from ".";

function SearchBarDemo(args: ComponentProps<typeof ModernSearchBar>) {
  const [value, setValue] = useState(args.value);
  return (
    <ModernSearchBar
      {...args}
      value={value}
      onChange={(next) => {
        setValue(next);
        args.onChange(next);
      }}
      onClear={() => {
        setValue("");
        args.onClear?.();
      }}
    />
  );
}

const meta = {
  title: "Inputs/ModernSearchBar",
  component: ModernSearchBar,
  args: {
    id: "search-courses",
    "aria-label": "Tìm kiếm khoá học",
    placeholder: "Tìm khoá học, giáo viên...",
    value: "",
    shortcut: true,
    onChange: fn(),
    onClear: fn(),
  },
  render: (args) => <SearchBarDemo {...args} />,
} satisfies Meta<typeof ModernSearchBar>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default expandable search bar with keyboard "/" shortcut hint. */
export const Playground: Story = {};

/** Use when a query is active so the user can clear it with one click or Escape. */
export const WithValue: Story = {
  args: { id: "search-with-value", value: "Toán lớp 6" },
};

/** Use when the "/" keyboard shortcut should be hidden (e.g. inside a modal). */
export const WithoutShortcut: Story = {
  args: { id: "search-no-shortcut", shortcut: false },
};

/** Use in narrow toolbars where a tighter resting and expanded width is needed. */
export const CustomWidth: Story = {
  args: { id: "search-compact", width: 180, expandedWidth: 260 },
};
