import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import ModernDropzone from ".";

const meta = {
  title: "Inputs/ModernDropzone",
  component: ModernDropzone,
  args: {
    label: "Kéo thả tệp vào đây hoặc bấm để chọn",
    hint: "Hỗ trợ PDF, DOCX, PNG tối đa 10 MB",
    accept: ".pdf,.docx,.png",
    multiple: true,
    disabled: false,
    busy: false,
    onFiles: fn(),
  },
} satisfies Meta<typeof ModernDropzone>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default multi-file dropzone for attachments and assignment submissions. */
export const Playground: Story = {};

/** Use when only one file (such as a cover image or import archive) may be selected. */
export const SingleFile: Story = {
  args: {
    multiple: false,
    accept: "image/*",
    label: "Chọn một ảnh bìa khoá học",
    hint: "Định dạng PNG hoặc JPG",
  },
};

/** Use while an upload is in flight to show progress and prevent duplicate drops. */
export const Busy: Story = {
  args: {
    busy: true,
    label: "Đang tải tệp lên...",
    hint: "Vui lòng chờ trong giây lát",
  },
};

/** Use when file uploads are closed or unavailable due to permissions or deadlines. */
export const Disabled: Story = {
  args: {
    disabled: true,
    label: "Không thể tải tệp lên",
    hint: "Bài tập đã quá hạn nộp",
  },
};
