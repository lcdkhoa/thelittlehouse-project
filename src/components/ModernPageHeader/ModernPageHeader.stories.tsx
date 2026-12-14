import { Typography } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { GraduationCapIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernPageHeader from ".";

const meta = {
  title: "Layout/ModernPageHeader",
  component: ModernPageHeader,
  args: {
    eyebrow: "Quản lý đào tạo",
    title: "Khoá học của tôi",
    subtitle: "Tạo mới, sắp xếp chương mục và theo dõi tiến độ học viên.",
    count: 8,
    action: <ModernButton>Tạo khoá học</ModernButton>,
  },
} satisfies Meta<typeof ModernPageHeader>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default page header with eyebrow, h1 title, count, muted subtitle, and primary action. */
export const Playground: Story = {};

/** Use on nested detail or edit pages that need breadcrumb navigation above the title. */
export const WithBreadcrumbs: Story = {
  args: {
    eyebrow: undefined,
    count: undefined,
    breadcrumbs: [
      { label: "Trang chủ", href: "/teach" },
      { label: "Khoá học", href: "/teach/courses" },
      { label: "Toán lớp 6" },
    ],
    title: "Toán lớp 6",
    subtitle: "Chương trình học kỳ 1 dành cho khối 6.",
    action: <ModernButton buttonVariant="secondary">Chỉnh sửa</ModernButton>,
  },
};

/** Use when the title needs an inline leading emblem, status chip, metadata line, and top-aligned actions. */
export const WithIconAndAdornment: Story = {
  args: {
    eyebrow: undefined,
    icon: <GraduationCapIcon size={28} />,
    title: "Vật lý đại cương",
    count: 14,
    titleAdornment: <ModernChip label="Bản nháp" tone="warning" size="small" />,
    meta: (
      <Typography variant="caption" color="text.secondary">
        Giảng viên phụ trách: Nguyễn Minh An
      </Typography>
    ),
    actionAlign: "start",
    action: <ModernButton>Xuất bản</ModernButton>,
  },
};

/** Use when long dynamic titles should be clamped to N lines while keeping count and badge intact. */
export const ClampedTitle: Story = {
  args: {
    eyebrow: undefined,
    subtitle: undefined,
    count: undefined,
    title:
      "Khoá học bồi dưỡng kiến thức Toán học nâng cao dành cho học sinh trung học cơ sở năm học mới",
    titleMaxLines: 1,
    titleAdornment: <ModernChip label="Mới" tone="info" size="small" />,
    action: <ModernButton buttonVariant="ghost">Tuỳ chọn</ModernButton>,
  },
};
