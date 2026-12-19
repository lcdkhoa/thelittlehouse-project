import { Typography } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import ModernGroupCard from ".";

const meta = {
  title: "Layout/ModernGroupCard",
  component: ModernGroupCard,
  args: {
    label: "Cài đặt bài học",
    children: (
      <Typography variant="body2">
        Chọn loại bài và thời lượng mặc định áp dụng cho các bài mới tạo.
      </Typography>
    ),
  },
} satisfies Meta<typeof ModernGroupCard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default config group for exploring the eyebrow label, hint, and body slots. */
export const Playground: Story = {};

/** Use when the group label needs a short clarifying hint beside it. */
export const WithHint: Story = {
  args: {
    label: "Ngân hàng câu hỏi",
    hint: (
      <ModernHelpTooltip
        title="Câu hỏi trong nhóm được dùng lại cho nhiều bài kiểm tra."
        variant="info"
        bare
        ariaLabel="Ngân hàng câu hỏi"
      />
    ),
    children: (
      <Typography variant="body2">
        Thả câu hỏi vào nhóm để dùng lại cho nhiều bài kiểm tra.
      </Typography>
    ),
  },
};
