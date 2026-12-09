import { Box, Typography } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernPanel from "@/components/ModernPanel";
import ModernTextField from "@/components/ModernTextField";
import ModernAppPage from ".";

const meta = {
  title: "Layout/ModernAppPage",
  component: ModernAppPage,
  parameters: { layout: "fullscreen" },
  args: {
    variant: "list",
    title: "Khoá học của tôi",
    description: "Quản lý toàn bộ khoá học đang giảng dạy và bản nháp.",
    count: 12,
    actions: <ModernButton>Tạo khoá học</ModernButton>,
    children: (
      <ModernPanel title="Danh sách khoá học">
        <Typography variant="body2">Khu vực nội dung chính của trang danh sách.</Typography>
      </ModernPanel>
    ),
  },
  argTypes: {
    variant: { control: "inline-radio", options: ["list", "form", "workbench"] },
  },
} satisfies Meta<typeof ModernAppPage>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default list page frame inside the authenticated app shells (`/teach`, `/my-learning`, `/admin`). */
export const Playground: Story = {};

/** Use for single-column entry/settings pages; constrains the body to the reading measure (`720px`). */
export const FormVariant: Story = {
  args: {
    variant: "form",
    title: "Thông tin khoá học",
    description: "Nội dung biểu mẫu được giới hạn ở bề rộng đọc chuẩn và căn trái.",
    count: undefined,
    actions: <ModernButton>Lưu thay đổi</ModernButton>,
    children: (
      <ModernPanel title="Chi tiết khoá học">
        <Typography variant="body2">Cột nhập liệu căn trái, tối đa theo bề rộng đọc.</Typography>
      </ModernPanel>
    ),
  },
};

/** Use for full-height interactive editors or players that manage their own layout without a page header. */
export const WorkbenchVariant: Story = {
  args: {
    variant: "workbench",
    title: undefined,
    description: undefined,
    count: undefined,
    actions: undefined,
    toolbar: (
      <Box sx={{ px: 2, py: 1, borderBottom: "1px solid", borderColor: "divider" }}>
        <Typography variant="subtitle2">Thanh công cụ bàn soạn bài</Typography>
      </Box>
    ),
    children: (
      <Box sx={{ flex: 1, p: 2, bgcolor: "background.paper" }}>
        <Typography variant="body2">
          Bề mặt toàn chiều cao cho trình soạn thảo hoặc trình học.
        </Typography>
      </Box>
    ),
  },
};

/** Use when a list page combines title adornment, metadata line, and a filter toolbar. */
export const WithToolbarAndMeta: Story = {
  args: {
    variant: "list",
    title: "Bài kiểm tra giữa kỳ",
    description: undefined,
    count: "28 bài nộp",
    titleAdornment: <ModernChip label="Đang mở" tone="success" size="small" />,
    meta: (
      <Typography variant="caption" color="text.secondary">
        Cập nhật lần cuối: hôm nay
      </Typography>
    ),
    toolbar: (
      <ModernTextField
        id="app-page-filter"
        label="Tìm kiếm"
        size="small"
        placeholder="Lọc theo tên học viên…"
      />
    ),
    actions: <ModernButton buttonVariant="secondary">Xuất điểm</ModernButton>,
    children: (
      <ModernPanel>
        <Typography variant="body2">Danh sách bài làm của học viên.</Typography>
      </ModernPanel>
    ),
  },
};
