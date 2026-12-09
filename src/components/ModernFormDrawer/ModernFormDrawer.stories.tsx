import { IconButton, Stack, Typography } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState, type ComponentProps } from "react";
import { fn } from "storybook/test";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import { ChevronIcon } from "@/components/icons";
import ModernFormDrawer, { DrawerSection } from ".";

const meta = {
  title: "Overlays/ModernFormDrawer",
  component: ModernFormDrawer,
  args: {
    open: true,
    onClose: fn(),
    title: "Chỉnh sửa bài học",
    children: (
      <>
        <DrawerSection title="Thông tin cơ bản">
          <ModernTextField
            id="drawer-lesson-title"
            label="Tên bài học"
            labelPlacement="above"
            defaultValue="Bài 1: Mệnh đề và tập hợp"
          />
          <ModernTextField
            id="drawer-lesson-summary"
            label="Mô tả ngắn"
            labelPlacement="above"
            multiline
            rows={3}
            defaultValue="Giới thiệu khái niệm mệnh đề toán học và các phép toán trên tập hợp."
          />
        </DrawerSection>
        <DrawerSection title="Cài đặt hiển thị">
          <ModernTextField
            id="drawer-lesson-duration"
            label="Thời lượng dự kiến (phút)"
            labelPlacement="above"
            type="number"
            defaultValue={25}
          />
        </DrawerSection>
      </>
    ),
    footer: (
      <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
        <ModernButton buttonVariant="ghost">Huỷ</ModernButton>
        <ModernButton buttonVariant="primary">Lưu thay đổi</ModernButton>
      </Stack>
    ),
  },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ModernFormDrawer>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default open form drawer with sectioned fields and a pinned footer. */
export const Playground: Story = {};

/** Use when stepping through a queue (such as grading submissions) from the drawer header. */
export const WithHeaderAction: Story = {
  args: {
    title: "Chấm bài: Nguyễn An",
    headerAction: (
      <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
        <IconButton size="small" aria-label="Bài trước" onClick={fn()}>
          <ChevronIcon size={18} sx={{ transform: "rotate(90deg)" }} />
        </IconButton>
        <Typography variant="caption" color="text.secondary">
          2 / 18
        </Typography>
        <IconButton size="small" aria-label="Bài tiếp theo" onClick={fn()}>
          <ChevronIcon size={18} sx={{ transform: "rotate(-90deg)" }} />
        </IconButton>
      </Stack>
    ),
  },
};

/** Use when an authoring form needs extra horizontal space for multi-column or rich inputs. */
export const CustomWidth: Story = {
  args: {
    width: 680,
    title: "Cấu hình bài kiểm tra",
  },
};

function DrawerDemo(args: ComponentProps<typeof ModernFormDrawer>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ModernButton onClick={() => setOpen(true)}>Mở ngăn kéo biểu mẫu</ModernButton>
      <ModernFormDrawer {...args} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Use when testing open and close transitions triggered by a page action. */
export const Interactive: Story = {
  render: (args) => <DrawerDemo {...args} />,
};
