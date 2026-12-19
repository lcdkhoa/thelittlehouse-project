import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import ModernUpgradeModal from ".";

const meta = {
  title: "Overlays/ModernUpgradeModal",
  component: ModernUpgradeModal,
  args: {
    open: true,
    feature: "quiz_media",
    requiredPlan: { key: "premium", name: "Premium" },
    onClose: fn(),
  },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ModernUpgradeModal>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default open upgrade prompt for exploring feature and required-plan props. */
export const Playground: Story = {};

/** Use when a concrete premium feature (quiz media) triggered the upgrade prompt. */
export const Open: Story = {
  args: {
    open: true,
    feature: "quiz_media",
    requiredPlan: { key: "premium", name: "Premium" },
    onClose: fn(),
  },
};

/** Use when the lock is generic and no specific plan should be highlighted. */
export const WithoutPlan: Story = {
  args: { requiredPlan: null },
};
