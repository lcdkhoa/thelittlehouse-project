import { Stack } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernChip from "@/components/ModernChip";
import ModernField from ".";

const sampleChips = (
  <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
    <ModernChip label="Toán học" tone="brand" />
    <ModernChip label="Lớp 6" tone="neutral" />
  </Stack>
);

const meta = {
  title: "Inputs/ModernField",
  component: ModernField,
  args: {
    id: "course-tags",
    label: "Thẻ môn học",
    hint: "Chọn tối đa 3 thẻ phù hợp với nội dung khoá học",
    helperText: "Giúp học viên tìm thấy khoá học dễ hơn",
    required: false,
    error: false,
    children: sampleChips,
  },
} satisfies Meta<typeof ModernField>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default field wrapper for non-input controls such as chip groups, toggles, or dropzones. */
export const Playground: Story = {};

/** Use when a non-input control must be completed before submitting the form. */
export const Required: Story = {
  args: {
    id: "field-required",
    label: "Đối tượng học viên",
    hint: undefined,
    helperText: undefined,
    required: true,
  },
};

/** Use for Tier 1 field-owned validation errors (D-317→D-324) on non-input controls. */
export const FieldError: Story = {
  args: {
    id: "field-error",
    label: "Thẻ môn học",
    required: true,
    error: true,
    helperText: "Vui lòng chọn ít nhất một thẻ môn học",
  },
};
