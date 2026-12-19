import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernPlanIcon from ".";

const meta = {
  title: "Data/ModernPlanIcon",
  component: ModernPlanIcon,
  args: { tier: "free" },
} satisfies Meta<typeof ModernPlanIcon>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default plan icon for exploring the tier and size props. */
export const Playground: Story = {};

/** Use beside the free tier's name when listing plans or marking free access. */
export const Free: Story = {
  args: { tier: "free" },
};

/** Use beside the premium tier's name when listing plans or gating a feature. */
export const Premium: Story = {
  args: { tier: "premium" },
};

/** Use beside the ultra tier's name when listing plans or marking the top tier. */
export const Ultra: Story = {
  args: { tier: "ultra" },
};
