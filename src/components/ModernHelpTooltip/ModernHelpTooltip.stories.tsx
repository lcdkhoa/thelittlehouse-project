import { Stack } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernHelpTooltip, { type ModernHelpTooltipVariant } from ".";

const VARIANTS: ModernHelpTooltipVariant[] = ["help", "info", "warning", "error"];

const meta = {
  title: "Feedback/ModernHelpTooltip",
  component: ModernHelpTooltip,
  args: {
    title: "Đường dẫn tĩnh dùng để chia sẻ khoá học, chỉ gồm chữ thường và dấu gạch nối.",
    variant: "help",
    size: "small",
    bare: false,
    placement: "top",
    ariaLabel: "Giải thích đường dẫn",
  },
  argTypes: {
    variant: { control: "select", options: VARIANTS },
    size: { control: "inline-radio", options: ["small", "medium"] },
  },
} satisfies Meta<typeof ModernHelpTooltip>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default round help button that reveals an explanatory tooltip on hover or focus. */
export const Playground: Story = {};

/** Compare all four semantic tooltip variants (help, info, warning, error) side by side. */
export const AllVariants: Story = {
  render: () => (
    <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
      <ModernHelpTooltip variant="help" title="Gợi ý giải thích cách dùng." ariaLabel="Trợ giúp" />
      <ModernHelpTooltip
        variant="info"
        title="Thông tin bổ sung về tuỳ chọn này."
        ariaLabel="Thông tin"
      />
      <ModernHelpTooltip
        variant="warning"
        title="Cảnh báo thay đổi sẽ ảnh hưởng đến học viên."
        ariaLabel="Cảnh báo"
      />
      <ModernHelpTooltip variant="error" title="Cấu hình hiện tại chưa hợp lệ." ariaLabel="Lỗi" />
    </Stack>
  ),
};

/** Use next to form field labels where a subtle, unboxed inline hint fits better than a round badge. */
export const Bare: Story = {
  args: {
    bare: true,
    title: "Gợi ý nhỏ đặt cạnh nhãn trường nhập.",
    ariaLabel: "Gợi ý nhãn",
  },
};

/** Use in toolbars or section headers where a larger hit target matches adjacent controls. */
export const MediumSize: Story = {
  args: {
    size: "medium",
    variant: "info",
    title: "Nút cỡ vừa dùng cho thanh công cụ hoặc tiêu đề mục.",
  },
};

/** Use only with trusted static i18n HTML strings that require bold text or inline links. */
export const HtmlContent: Story = {
  args: {
    html: true,
    variant: "info",
    title: "Hỗ trợ <b>chữ đậm</b> và định dạng HTML tĩnh đáng tin cậy.",
  },
};
