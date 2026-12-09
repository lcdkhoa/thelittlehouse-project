import { Stack } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState, type ComponentProps } from "react";
import { fn } from "storybook/test";
import ModernButton from "@/components/ModernButton";
import { useSnackbar } from "@/contexts/SnackbarContext";
import ModernSnackbar, { type ModernSnackbarSeverity } from ".";

const SEVERITIES: ModernSnackbarSeverity[] = ["info", "success", "warning", "error"];

/**
 * Floating toast notification. Application code should call `useSnackbar()` from
 * `@/contexts/SnackbarContext` (see `ViaUseSnackbar`); direct `<ModernSnackbar />`
 * rendering is reserved for `SnackbarContext` itself.
 */
const meta = {
  title: "Feedback/ModernSnackbar",
  component: ModernSnackbar,
  args: {
    open: true,
    severity: "info",
    message: "Đã lưu thay đổi bài học.",
    autoHideDuration: null,
    showClose: false,
    onClose: fn(),
  },
  argTypes: {
    severity: { control: "select", options: SEVERITIES },
  },
} satisfies Meta<typeof ModernSnackbar>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default floating toast for inspecting severity, close button, and placement props. */
export const Playground: Story = {};

/** Use after a mutation succeeds (saving, publishing, enrolling). */
export const Success: Story = {
  args: {
    severity: "success",
    message: "Đã xuất bản khoá học thành công.",
  },
};

/** Use to warn about a non-blocking condition such as unstable connectivity. */
export const Warning: Story = {
  args: {
    severity: "warning",
    message: "Kết nối không ổn định, hệ thống đang thử lưu lại.",
  },
};

/** Canonical usage: app code calls `useSnackbar().success()` / `.error()` instead of rendering `<ModernSnackbar />` directly. */
function UseSnackbarDemo() {
  const snackbar = useSnackbar();
  return (
    <Stack direction="row" spacing={1.5}>
      <ModernButton
        buttonVariant="primary"
        onClick={() => snackbar.success("Đã lưu thay đổi bài học.")}
      >
        Thông báo thành công
      </ModernButton>
      <ModernButton
        buttonVariant="danger"
        onClick={() => snackbar.error("Không thể kết nối máy chủ, vui lòng thử lại.")}
      >
        Thông báo lỗi
      </ModernButton>
    </Stack>
  );
}

/** Canonical usage via `useSnackbar()` hook from `@/contexts/SnackbarContext`. */
export const ViaUseSnackbar: Story = {
  render: () => <UseSnackbarDemo />,
};

/** Use for tier-3 system errors (500, offline, timeout) that cannot be tied to one field. */
export const ErrorTone: Story = {
  args: {
    severity: "error",
    message: "Không thể tải tệp lên máy chủ, vui lòng thử lại sau.",
    showClose: true,
  },
};

/** Use when the toast should expose an explicit manual close button. */
export const WithCloseButton: Story = {
  args: {
    severity: "info",
    message: "Thông báo này có nút đóng thủ công.",
    showClose: true,
  },
};

function SnackbarDemo(args: ComponentProps<typeof ModernSnackbar>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ModernButton onClick={() => setOpen(true)}>Hiện thông báo</ModernButton>
      <ModernSnackbar
        {...args}
        open={open}
        autoHideDuration={3000}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

/** Use when testing open/auto-hide transitions triggered by a user action. */
export const Interactive: Story = {
  render: (args) => <SnackbarDemo {...args} />,
};
