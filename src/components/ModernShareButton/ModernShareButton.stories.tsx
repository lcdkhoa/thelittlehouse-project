import { Stack } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernShareButton from ".";

const meta = {
  title: "Actions/ModernShareButton",
  component: ModernShareButton,
  args: {
    title: "Toán lớp 6 — Học kỳ 1",
    url: "https://nha-nho.example.com/courses/toan-6",
    privateNotice: false,
    size: "small",
  },
  argTypes: {
    size: { control: "inline-radio", options: ["small", "medium"] },
  },
} satisfies Meta<typeof ModernShareButton>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default share button for public courses and lessons (copies URL or opens native share sheet). */
export const Playground: Story = {};

/** Use on private courses to remind the sharer that recipients still need an invite or enrollment. */
export const PrivateCourse: Story = {
  args: {
    title: "Lớp Toán 6A (Riêng tư)",
    url: "https://nha-nho.example.com/courses/toan-6a",
    privateNotice: true,
  },
};

/** Compare small (card/toolbar) and medium (course header) icon sizes side by side. */
export const Sizes: Story = {
  render: (args) => (
    <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
      <ModernShareButton {...args} size="small" />
      <ModernShareButton {...args} size="medium" />
    </Stack>
  ),
};
