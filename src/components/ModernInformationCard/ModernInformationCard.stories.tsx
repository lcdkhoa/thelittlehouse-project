import { Stack, Typography } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernButton from "@/components/ModernButton";
import { BookOpenIcon } from "@/components/icons";
import ModernInformationCard from ".";

const meta = {
  title: "Data/ModernInformationCard",
  component: ModernInformationCard,
  args: {
    title: "Thông tin khoá học",
    children: (
      <Stack spacing={0.75}>
        <Typography variant="body2" color="text.secondary">
          12 chương · 48 bài học · Khoảng 8 giờ học
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Trình độ: Cơ bản đến nâng cao
        </Typography>
      </Stack>
    ),
  },
  decorators: [
    (Story) => (
      <Stack sx={{ maxWidth: 360 }}>
        <Story />
      </Stack>
    ),
  ],
} satisfies Meta<typeof ModernInformationCard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default sidebar information card with an eyebrow title and body slot. */
export const Playground: Story = {};

/** Use when the card needs a leading eyebrow icon and a footer call to action. */
export const WithIconAndActions: Story = {
  args: {
    title: "Giảng viên phụ trách",
    icon: <BookOpenIcon size={16} sx={{ color: "primary.main" }} />,
    children: (
      <Typography variant="body2" color="text.secondary">
        Cô Nguyễn Minh Thư — 10 năm kinh nghiệm giảng dạy Toán THPT.
      </Typography>
    ),
    actions: (
      <ModernButton buttonVariant="secondary" size="small" fullWidth>
        Xem hồ sơ giảng viên
      </ModernButton>
    ),
  },
};

/** Use for compact read-only metadata blocks without footer actions. */
export const Compact: Story = {
  args: {
    title: "Tiến độ tuần này",
    children: (
      <Typography variant="body2" color="text.primary">
        Đã hoàn thành 4 / 5 bài học bắt buộc.
      </Typography>
    ),
  },
};
