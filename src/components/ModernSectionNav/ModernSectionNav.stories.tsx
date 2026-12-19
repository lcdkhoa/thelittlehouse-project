import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { CreditCardIcon, FileIcon, UsersIcon } from "@/components/icons";
import ModernSectionNav, { type SectionNavItem } from ".";

const ITEMS: SectionNavItem[] = [
  { href: "/admin/users", label: "Người dùng" },
  { href: "/admin/orders", label: "Đơn hàng" },
  { href: "/admin/plans", label: "Gói" },
];

const meta = {
  title: "Navigation/ModernSectionNav",
  component: ModernSectionNav,
  args: { scope: "Quản trị", items: ITEMS },
  parameters: { nextjs: { navigation: { pathname: "/admin/orders" } } },
} satisfies Meta<typeof ModernSectionNav>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default area sub-nav for exploring scope, items, and active-tab matching. */
export const Playground: Story = {};

/** Use when each destination benefits from a leading glyph for faster scanning. */
export const WithIcons: Story = {
  args: {
    items: [
      { href: "/admin/users", label: "Người dùng", icon: <UsersIcon size={18} /> },
      { href: "/admin/orders", label: "Đơn hàng", icon: <FileIcon size={18} /> },
      { href: "/admin/plans", label: "Gói", icon: <CreditCardIcon size={18} /> },
    ],
  },
};

/** Use on dense areas where tabs need compact labels below the sm breakpoint. */
export const ShortLabels: Story = {
  args: {
    items: [
      { href: "/admin/users", label: "Người dùng", shortLabel: "Dùng" },
      { href: "/admin/orders", label: "Đơn hàng", shortLabel: "Đơn" },
      { href: "/admin/plans", label: "Gói" },
    ],
  },
};
