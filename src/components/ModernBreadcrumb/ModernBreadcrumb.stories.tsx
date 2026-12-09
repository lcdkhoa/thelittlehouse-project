import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import ModernBreadcrumb from ".";

const meta = {
  title: "Navigation/ModernBreadcrumb",
  component: ModernBreadcrumb,
  args: {
    items: [
      { label: "Giảng dạy", href: "/teach" },
      { label: "Toán lớp 10", href: "/teach/courses/toan-10" },
      { label: "Chương 1: Mệnh đề" },
    ],
  },
} satisfies Meta<typeof ModernBreadcrumb>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default multi-level breadcrumb trail where parent items link and the last item is current. */
export const Playground: Story = {};

/** Use in editors or forms where leaving the page must trigger an unsaved-changes guard. */
export const GuardedNavigation: Story = {
  args: {
    items: [
      { label: "Giảng dạy", onClick: fn() },
      { label: "Ngữ văn 9", onClick: fn() },
      { label: "Soạn bài kiểm tra" },
    ],
  },
};

/** Use for shallow two-step hierarchies such as top-level section subpages. */
export const TwoLevels: Story = {
  args: {
    items: [{ label: "Lớp học của tôi", href: "/my-learning" }, { label: "Tiến độ học tập" }],
  },
};
