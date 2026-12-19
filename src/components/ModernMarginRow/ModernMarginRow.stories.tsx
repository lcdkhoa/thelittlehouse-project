import { Box } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import ModernButton from "@/components/ModernButton";
import { PencilIcon } from "@/components/icons";
import ModernMarginRow from ".";

const meta = {
  title: "Layout/ModernMarginRow",
  component: ModernMarginRow,
  args: {
    margin: "Ghi chú",
    children: "Nội dung chính của dòng, ví dụ một đoạn diễn giải ngắn.",
  },
} satisfies Meta<typeof ModernMarginRow>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default row for exploring the margin column, body, and tone props. */
export const Playground: Story = {};

/** Use when the row offers a trailing action such as editing or removing the entry. */
export const WithAction: Story = {
  args: {
    margin: "Bài 1",
    children: "Đọc hiểu đoạn văn ngắn và trả lời hai câu hỏi.",
    action: (
      <ModernButton buttonVariant="ghost" startIcon={<PencilIcon size={16} />} onClick={fn()}>
        Sửa
      </ModernButton>
    ),
  },
};

/** Use when the margin note needs an amber warning tone to draw the eye. */
export const WarningTone: Story = {
  args: {
    margin: "Cần nộp",
    children: "Bài tập còn thiếu, học sinh cần nộp trước Chủ nhật tuần này.",
    tone: "warning",
  },
};

/** Use inside a semantic list when rows should be announced as list items. */
export const AsList: Story = {
  render: () => (
    <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0 }}>
      <ModernMarginRow component="li" margin="Bài 1">
        Đọc hiểu đoạn văn ngắn.
      </ModernMarginRow>
      <ModernMarginRow component="li" margin="Bài 2">
        Luyện tập từ vựng chủ đề gia đình.
      </ModernMarginRow>
      <ModernMarginRow component="li" margin="Bài 3" tone="warning">
        Bài tập về nhà chưa hoàn thành.
      </ModernMarginRow>
    </Box>
  ),
};
