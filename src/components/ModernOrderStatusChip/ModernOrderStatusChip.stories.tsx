import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernOrderStatusChip from ".";

const meta = {
  title: "Data/ModernOrderStatusChip",
  component: ModernOrderStatusChip,
  args: { status: "PAID" },
} satisfies Meta<typeof ModernOrderStatusChip>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default order-status chip for exploring the status-to-tone mapping. */
export const Playground: Story = {};

/** Use when the payment is confirmed and the plan upgrade has been applied. */
export const Paid: Story = {
  args: { status: "PAID" },
};

/** Use while the order waits for payment confirmation (an admin confirms VietQR transfers). */
export const Pending: Story = {
  args: { status: "PENDING" },
};

/** Use when the order was cancelled and no payment will be taken. */
export const Canceled: Story = {
  args: { status: "CANCELED" },
};

/** Use when the payment attempt failed; the buyer can start a new checkout. */
export const Failed: Story = {
  args: { status: "FAILED" },
};
