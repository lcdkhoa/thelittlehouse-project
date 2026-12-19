import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernNumberBadge from ".";

const meta = {
  title: "Data/ModernNumberBadge",
  component: ModernNumberBadge,
  args: { n: 1 },
} satisfies Meta<typeof ModernNumberBadge>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default numbered badge for exploring the digit and pill size props. */
export const Playground: Story = {};

/** Use when the count can exceed two digits and the pill must still read clearly. */
export const LargeNumber: Story = {
  args: { n: 128 },
};
