import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { CreditCardIcon, GearIcon, LockIcon, MegaphoneIcon, PaletteIcon } from "@/components/icons";
import ModernSectionNav, { type SectionNavItem } from ".";

const ITEMS: SectionNavItem[] = [
  { href: "/account", label: "Hồ sơ" },
  { href: "/account/subscription", label: "Gói và thanh toán" },
  { href: "/account/theme", label: "Giao diện" },
  { href: "/account/communications", label: "Thông báo" },
  { href: "/account/security", label: "Bảo mật" },
];

const meta = {
  title: "Navigation/ModernSectionNav",
  component: ModernSectionNav,
  args: { scope: "Tài khoản", items: ITEMS },
  parameters: { nextjs: { navigation: { pathname: "/account/subscription" } } },
} satisfies Meta<typeof ModernSectionNav>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default area sub-nav for exploring scope, items, and active-tab matching. */
export const Playground: Story = {};

/** Use when each destination benefits from a leading glyph for faster scanning. */
export const WithIcons: Story = {
  args: {
    items: [
      { href: "/account", label: "Hồ sơ", icon: <GearIcon size={16} /> },
      {
        href: "/account/subscription",
        label: "Gói và thanh toán",
        icon: <CreditCardIcon size={16} />,
      },
      { href: "/account/theme", label: "Giao diện", icon: <PaletteIcon size={16} /> },
      { href: "/account/communications", label: "Thông báo", icon: <MegaphoneIcon size={16} /> },
      { href: "/account/security", label: "Bảo mật", icon: <LockIcon size={16} /> },
    ],
  },
};

/** Use on dense areas where tabs need compact labels below the sm breakpoint. */
export const ShortLabels: Story = {
  args: {
    items: [
      { href: "/account", label: "Hồ sơ" },
      { href: "/account/subscription", label: "Gói và thanh toán", shortLabel: "Gói" },
      { href: "/account/theme", label: "Giao diện" },
      { href: "/account/communications", label: "Thông báo" },
      { href: "/account/security", label: "Bảo mật" },
    ],
  },
};
