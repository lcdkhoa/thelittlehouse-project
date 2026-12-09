import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SparkleIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernPremiumFeature from ".";

const meta = {
  title: "Feedback/ModernPremiumFeature",
  component: ModernPremiumFeature,
  args: {
    allowed: false,
    icon: <SparkleIcon size={24} />,
  },
} satisfies Meta<typeof ModernPremiumFeature>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default lock-badge wrapper for exploring entitled vs locked states around an icon or control. */
export const Playground: Story = {};

/** Use when the current plan does not entitle the feature, overlaying a warning lock badge. */
export const Locked: Story = {
  args: {
    allowed: false,
  },
};

/** Use when the plan entitles the feature, rendering the wrapped icon cleanly without a badge. */
export const Allowed: Story = {
  args: {
    allowed: true,
  },
};

/** Use when gating a button or action trigger rather than a standalone icon. */
export const WrappingButton: Story = {
  args: {
    allowed: false,
    icon: (
      <ModernButton buttonVariant="secondary" size="small">
        Tạo chứng chỉ
      </ModernButton>
    ),
  },
};
