import { Typography } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState, type ComponentProps } from "react";
import { fn } from "storybook/test";
import ModernButton from "@/components/ModernButton";
import ModernDialog from ".";

const meta = {
  title: "Overlays/ModernDialog",
  component: ModernDialog,
  args: {
    open: true,
    onClose: fn(),
    title: "Xoá bài học?",
    children: (
      <Typography>Bài học và tiến độ của học sinh sẽ bị xoá. Không hoàn tác được.</Typography>
    ),
  },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ModernDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default open dialog for inspecting header, body, and sizing props. */
export const Playground: Story = {};

/** Use for destructive or irreversible confirmations with explicit Cancel and Confirm actions. */
export const Confirm: Story = {
  args: {
    footer: (
      <>
        <ModernButton buttonVariant="ghost">Huỷ</ModernButton>
        <ModernButton buttonVariant="danger">Xoá</ModernButton>
      </>
    ),
  },
};

function DialogDemo(args: ComponentProps<typeof ModernDialog>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ModernButton onClick={() => setOpen(true)}>Mở hộp thoại</ModernButton>
      <ModernDialog {...args} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Use when testing open/close transitions triggered by a page button. */
export const Interactive: Story = {
  render: (args) => <DialogDemo {...args} />,
};
