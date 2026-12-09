import { Box, Typography } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import ModernPanel from ".";

const meta = {
  title: "Layout/ModernPanel",
  component: ModernPanel,
  args: {
    title: "Danh sách lớp học",
    count: "3 lớp",
    description: "Quản lý học viên và lịch học cho từng lớp.",
    action: <ModernButton size="small">Tạo lớp mới</ModernButton>,
    bodyPadding: true,
    children: (
      <Typography variant="body2">Nội dung chính nằm trong khung viền giấy của bảng.</Typography>
    ),
  },
} satisfies Meta<typeof ModernPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default framed content surface with header title, count, description, and action slot. */
export const Playground: Story = {};

/** Use when the panel needs a search or filter toolbar between the header and the body. */
export const WithToolbar: Story = {
  args: {
    toolbar: (
      <ModernTextField
        id="panel-search-input"
        label="Tìm lớp"
        size="small"
        placeholder="Nhập tên lớp…"
      />
    ),
  },
};

/** Use for a plain framed surface when no header title or action is needed. */
export const PlainSurface: Story = {
  args: {
    title: undefined,
    count: undefined,
    description: undefined,
    action: undefined,
    children: (
      <Typography variant="body2">
        Khung giấy trơn không có phần đầu trang, dùng cho khối nội dung độc lập.
      </Typography>
    ),
  },
};

/** Use with `bodyPadding={false}` when embedding a flush child such as `ModernTable flush` to avoid double borders. */
export const FlushBody: Story = {
  args: {
    title: "Bảng điểm",
    count: "24 học viên",
    description: undefined,
    action: undefined,
    bodyPadding: false,
    children: (
      <Box sx={{ p: 2, bgcolor: "background.body" }}>
        <Typography variant="body2">
          Nội dung sát viền (dùng cho bảng dữ liệu có sẵn lề trong).
        </Typography>
      </Box>
    ),
  },
};
