import { Typography } from "@mui/material";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import ModernStubCard from ".";

const meta = {
  title: "Layout/ModernStubCard",
  component: ModernStubCard,
  args: {
    tone: "plain",
    "aria-label": "Gói hiện tại",
    children: (
      <Typography variant="body2">Gói Miễn phí — nâng cấp để mở khoá thêm tính năng.</Typography>
    ),
    stub: (
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        MIỄN PHÍ
      </Typography>
    ),
  },
} satisfies Meta<typeof ModernStubCard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default stub card for exploring tone, plan, stamp colour, and width props. */
export const Playground: Story = {};

/** Use for a free or unpaid plan ticket, with no foil. */
export const Plain: Story = {
  args: {
    tone: "plain",
    children: (
      <Typography variant="body2">Gói Miễn phí — nâng cấp để mở khoá thêm tính năng.</Typography>
    ),
    stub: (
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        MIỄN PHÍ
      </Typography>
    ),
  },
};

/** Use for an active Premium plan ticket. */
export const FoilPremium: Story = {
  args: {
    tone: "foil",
    plan: "premium",
    children: <Typography variant="body2">Gói Premium — gia hạn đến 19/01/2027.</Typography>,
    stub: (
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        PREMIUM
      </Typography>
    ),
  },
};

/** Use for an active Ultra plan ticket. */
export const FoilUltra: Story = {
  args: {
    tone: "foil",
    plan: "ultra",
    children: <Typography variant="body2">Gói Ultra — gia hạn đến 19/01/2027.</Typography>,
    stub: (
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        ULTRA
      </Typography>
    ),
  },
};

/** Stamp tone, success colour. No screen uses stamp yet — payment outcomes use `plain`. */
export const StampSuccess: Story = {
  args: {
    tone: "stamp",
    stampColor: "success",
    children: <Typography variant="body2">Thanh toán thành công — đơn LH-2026-ABCD.</Typography>,
    stub: (
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        ĐÃ THANH TOÁN
      </Typography>
    ),
  },
};

/** Stamp tone, warning colour. No screen uses stamp yet. */
export const StampWarning: Story = {
  args: {
    tone: "stamp",
    stampColor: "warning",
    children: (
      <Typography variant="body2">Đơn LH-2026-ABCD đang chờ xác nhận thanh toán.</Typography>
    ),
    stub: (
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        CHỜ XÁC NHẬN
      </Typography>
    ),
  },
};

/** Stamp tone, error colour. No screen uses stamp yet. */
export const StampError: Story = {
  args: {
    tone: "stamp",
    stampColor: "error",
    children: <Typography variant="body2">Thanh toán thất bại — đơn LH-2026-ABCD.</Typography>,
    stub: (
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        THẤT BẠI
      </Typography>
    ),
  },
};
