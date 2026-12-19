import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  InfoIcon,
  StackIcon,
  UsersIcon,
} from "@/components/icons";
import ModernStatStrip, { Stat } from ".";

const meta = {
  title: "Layout/ModernStatStrip",
  component: ModernStatStrip,
  args: {
    children: (
      <>
        <Stat icon={<UsersIcon size={20} />} value="128" label="Học sinh" palette="primary" />
        <Stat
          icon={<CheckCircleIcon size={20} />}
          value="96"
          label="Đã hoàn thành"
          palette="success"
        />
        <Stat icon={<ClockIcon size={20} />} value="12" label="Chờ chấm" palette="warning" />
      </>
    ),
  },
} satisfies Meta<typeof ModernStatStrip>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default summary bar for exploring Stat items and extra blocks. */
export const Playground: Story = {};

/** Use to compare every stat palette when choosing colours for a new summary bar. */
export const AllPalettes: Story = {
  render: () => (
    <ModernStatStrip>
      <Stat icon={<UsersIcon size={20} />} value="320" label="Học sinh" palette="primary" />
      <Stat icon={<StackIcon size={20} />} value="24" label="Khoá học" palette="secondary" />
      <Stat icon={<CheckCircleIcon size={20} />} value="286" label="Hoàn thành" palette="success" />
      <Stat icon={<AlertCircleIcon size={20} />} value="9" label="Lỗi nộp bài" palette="error" />
      <Stat icon={<ClockIcon size={20} />} value="12" label="Chờ chấm" palette="warning" />
      <Stat icon={<InfoIcon size={20} />} value="4" label="Thông báo mới" palette="info" />
    </ModernStatStrip>
  ),
};
