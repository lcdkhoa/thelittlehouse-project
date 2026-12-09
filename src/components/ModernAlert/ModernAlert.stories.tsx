import { Stack } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import ModernAlert, { type ModernAlertSeverity } from ".";

const SEVERITIES: ModernAlertSeverity[] = ["info", "success", "warning", "error"];

const meta = {
  title: "Feedback/ModernAlert",
  component: ModernAlert,
  args: {
    severity: "info",
    children: "Lịch học tuần này đã được cập nhật cho toàn bộ lớp.",
  },
  argTypes: {
    severity: { control: "select", options: SEVERITIES },
  },
} satisfies Meta<typeof ModernAlert>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default inline status alert for exploring severity, icon visibility, and close affordance. */
export const Playground: Story = {};

/** Compare all four semantic severities (info, success, warning, error) side by side. */
export const AllSeverities: Story = {
  render: () => (
    <Stack spacing={1.5}>
      <ModernAlert severity="info">
        Thông tin: Học viên có thể xem lại bài giảng bất kỳ lúc nào.
      </ModernAlert>
      <ModernAlert severity="success">Thành công: Đã lưu cấu hình bài kiểm tra.</ModernAlert>
      <ModernAlert severity="warning">
        Lưu ý: Khoá học đang ở chế độ nháp và chưa hiển thị với học viên.
      </ModernAlert>
      <ModernAlert severity="error">Lỗi: Ngày kết thúc phải sau ngày bắt đầu.</ModernAlert>
    </Stack>
  ),
};

/** Use when the user can dismiss the inline banner after reading it. */
export const Closable: Story = {
  args: {
    severity: "info",
    onClose: fn(),
    children: "Bạn có thể đóng thông báo này sau khi đã kiểm tra xong.",
  },
};

/** Use when the surrounding container (such as a modal header) already shows a severity icon. */
export const HiddenIcon: Story = {
  args: {
    severity: "warning",
    hideIcon: true,
    children: "Tiêu đề hộp thoại đã có biểu tượng cảnh báo nên không cần lặp lại.",
  },
};
