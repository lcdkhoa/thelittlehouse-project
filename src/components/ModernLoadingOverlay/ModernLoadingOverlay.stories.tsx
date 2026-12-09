import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, useState, type ComponentProps } from "react";
import ModernButton from "@/components/ModernButton";
import ModernLoadingOverlay from ".";

const meta = {
  title: "Feedback/ModernLoadingOverlay",
  component: ModernLoadingOverlay,
  args: {
    open: true,
    label: "Đang lưu bài giảng…",
  },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ModernLoadingOverlay>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default blocking viewport overlay shown while an async mutation is in flight. */
export const Playground: Story = {};

/** Use without a custom label to fall back to the localized common processing message. */
export const DefaultLabel: Story = {
  args: {
    open: true,
    label: undefined,
  },
};

/** Closed state keeps the backdrop mounted in the DOM with hidden visibility. */
export const Closed: Story = {
  args: {
    open: false,
    label: "Đang xử lý…",
  },
};

function LoadingOverlayDemo(args: ComponentProps<typeof ModernLoadingOverlay>) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setOpen(false), 2000);
    return () => clearTimeout(timer);
  }, [open]);

  return (
    <>
      <ModernButton onClick={() => setOpen(true)}>Bắt đầu xử lý (tự đóng sau 2s)</ModernButton>
      <ModernLoadingOverlay {...args} open={open} />
    </>
  );
}

/** Use when testing the blocking overlay triggered from a button (auto-closes after 2 seconds). */
export const Interactive: Story = {
  render: (args) => <LoadingOverlayDemo {...args} />,
};
