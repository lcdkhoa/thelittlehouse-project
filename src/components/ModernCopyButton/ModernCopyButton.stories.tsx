import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernCopyButton from ".";

const meta = {
  title: "Actions/ModernCopyButton",
  component: ModernCopyButton,
  args: { value: "LH-2026-ABCD" },
} satisfies Meta<typeof ModernCopyButton>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default icon-only copy button for exploring tooltip and size props. */
export const Playground: Story = {};

/** Use in dense toolbars where an icon button with a tooltip saves space. */
export const IconOnly: Story = {
  args: { value: "LH-2026-ABCD", tooltipText: "Sao chép mã giảm giá" },
};

/** Use when the copy action needs a visible text label beside form fields. */
export const WithLabel: Story = {
  args: { value: "LH-2026-ABCD", label: "Sao chép mã" },
};
