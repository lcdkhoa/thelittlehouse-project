import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernText from ".";

const meta = {
  title: "Layout/ModernText",
  component: ModernText,
  args: {
    variant: "body1",
    children:
      "Dòng thứ nhất của đoạn văn bản.\nDòng thứ hai tự động xuống dòng nhờ white-space: pre-line.",
  },
} satisfies Meta<typeof ModernText>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default typography drop-in that preserves authored newlines (`\n`) via `white-space: pre-line`. */
export const Playground: Story = {};

/** Use for secondary descriptions or i18n strings containing explicit line breaks. */
export const MultiLine: Story = {
  args: {
    variant: "body2",
    color: "text.secondary",
    children: "Lưu ý 1: Chuẩn bị bài trước khi vào lớp.\nLưu ý 2: Nộp bài tập đúng hạn.",
  },
};

/** Use when single-line ellipsis truncation is required (`noWrap` disables the `pre-line` default). */
export const NoWrap: Story = {
  args: {
    noWrap: true,
    sx: { maxWidth: 260 },
    children: "Tiêu đề rất dài sẽ được rút gọn bằng dấu ba chấm khi bật noWrap.",
  },
};

/** Use with any MUI `Typography` variant such as headings while keeping the same API. */
export const HeadingVariant: Story = {
  args: {
    variant: "h4",
    children: "Tiêu đề sử dụng biến thể h4",
  },
};
