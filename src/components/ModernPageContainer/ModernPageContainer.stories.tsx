import { Typography } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernPanel from "@/components/ModernPanel";
import ModernPageContainer, { type PageTier } from ".";

const TIERS: PageTier[] = ["reading", "content", "wide"];

const meta = {
  title: "Layout/ModernPageContainer",
  component: ModernPageContainer,
  parameters: { layout: "fullscreen" },
  args: {
    tier: "content",
    children: (
      <ModernPanel title="Khung nội dung chuẩn (content)">
        <Typography variant="body2">
          Bề rộng tối đa theo tier content, dùng cho danh sách và màn hình chi tiết.
        </Typography>
      </ModernPanel>
    ),
  },
  argTypes: {
    tier: { control: "inline-radio", options: TIERS },
  },
} satisfies Meta<typeof ModernPageContainer>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default tiered content column for pages outside the three app shells. */
export const Playground: Story = {};

/** Use for single-column reading, forms, settings, or auth screens (`reading` tier). */
export const ReadingTier: Story = {
  args: {
    tier: "reading",
    children: (
      <ModernPanel title="Khung đọc & biểu mẫu (reading)">
        <Typography variant="body2">
          Cột đơn hẹp hơn giúp mắt dễ theo dõi khi đọc bài học hoặc điền biểu mẫu.
        </Typography>
      </ModernPanel>
    ),
  },
};

/** Use for dense data tables or course catalog browse grids (`wide` tier). */
export const WideTier: Story = {
  args: {
    tier: "wide",
    children: (
      <ModernPanel title="Khung bảng rộng (wide)">
        <Typography variant="body2">
          Dành cho bảng dữ liệu nhiều cột hoặc lưới thẻ khoá học.
        </Typography>
      </ModernPanel>
    ),
  },
};
