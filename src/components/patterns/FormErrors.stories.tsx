import { Stack } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import { useSnackbar } from "@/contexts/SnackbarContext";

function FormErrorsDemo() {
  const snackbar = useSnackbar();
  return (
    <Stack spacing={2} sx={{ maxWidth: 480 }}>
      <ModernAlert id="form-error-banner" severity="error">
        Tầng 2 (lỗi form): Không thể lưu khoá học vì ngày kết thúc phải sau ngày bắt đầu.
      </ModernAlert>
      <ModernTextField
        id="pattern-course-slug"
        label="Đường dẫn khoá học"
        defaultValue="toan-6"
        error
        helperText="Tầng 1 (lỗi field): Đường dẫn này đã được sử dụng."
      />
      <ModernButton
        buttonVariant="secondary"
        onClick={() => snackbar.error("Tầng 3 (lỗi hệ thống): Mất kết nối máy chủ, thử lại sau.")}
      >
        Kích hoạt lỗi hệ thống (ModernSnackbar)
      </ModernButton>
    </Stack>
  );
}

const meta = {
  title: "Patterns/FormErrors",
  component: FormErrorsDemo,
} satisfies Meta<typeof FormErrorsDemo>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Reference composition of the 3-tier form error model (D-317→D-324): field, form banner, and system toast. */
export const ThreeTiers: Story = {};
