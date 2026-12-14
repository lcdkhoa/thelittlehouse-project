import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { GraduationCapIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernEmptyState from ".";

const meta = {
  title: "Feedback/ModernEmptyState",
  component: ModernEmptyState,
  args: {
    icon: <GraduationCapIcon size={32} />,
    title: "Chưa có khoá học nào",
    description: "Các khoá học bạn đăng ký hoặc tạo mới sẽ xuất hiện tại đây.",
    action: <ModernButton withArrow>Khám phá khoá học</ModernButton>,
  },
} satisfies Meta<typeof ModernEmptyState>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default empty state card with icon, headline, description, and primary call to action. */
export const Playground: Story = {};

/** Use for secondary tabs or sections where only a brief description is needed without a title or button. */
export const Minimal: Story = {
  args: {
    title: undefined,
    description: "Chưa có ghi chú nào trong bài học này.",
    action: undefined,
  },
};

/** Use when the empty state is informational and has no immediate next action. */
export const WithoutAction: Story = {
  args: {
    title: "Chưa có chứng chỉ",
    description: "Hoàn thành toàn bộ bài học bắt buộc để nhận chứng chỉ khoá học.",
    action: undefined,
  },
};
