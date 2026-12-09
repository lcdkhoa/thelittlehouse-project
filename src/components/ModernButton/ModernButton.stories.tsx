import { Stack } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import ModernButton, { type ModernButtonVariant } from ".";

const VARIANTS: ModernButtonVariant[] = ["primary", "secondary", "ghost", "son", "straw", "danger"];

const meta = {
  title: "Actions/ModernButton",
  component: ModernButton,
  args: { children: "Lưu thay đổi", buttonVariant: "primary", onClick: fn() },
  argTypes: { buttonVariant: { control: "select", options: VARIANTS } },
} satisfies Meta<typeof ModernButton>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default interactive button for exploring variant, loading, and disabled states. */
export const Playground: Story = {};

/** Use for primary call-to-action buttons that invite the learner forward. */
export const WithArrow: Story = { args: { withArrow: true, children: "Bắt đầu học" } };

/** Use while an async mutation is in flight to prevent duplicate submissions. */
export const Loading: Story = { args: { loading: true } };

/** Use when an action is temporarily unavailable until prerequisites are met. */
export const Disabled: Story = { args: { disabled: true } };

/** Compare all six semantic button intents side by side. */
export const AllVariants: Story = {
  render: (args) => (
    <Stack direction="row" spacing={2} sx={{ flexWrap: "wrap", gap: 2 }}>
      {VARIANTS.map((v) => (
        <ModernButton key={v} {...args} buttonVariant={v}>
          {v}
        </ModernButton>
      ))}
    </Stack>
  ),
};
