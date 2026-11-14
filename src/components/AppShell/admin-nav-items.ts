import type { ComponentType } from "react";
import {
  ActivityIcon,
  BookOpenIcon,
  CreditCardIcon,
  CrownIcon,
  FileIcon,
  HomeIcon,
  MedalIcon,
  MegaphoneIcon,
  TagIcon,
  UsersIcon,
} from "@/components/icons";

export type AdminBadgeKey = "certificates" | "orders" | "health";

export interface AdminNavItemDef {
  href: string;
  labelKey: string;
  icon: ComponentType<{ size?: number }>;
  badgeKey?: AdminBadgeKey;
  exact?: boolean;
}

export interface AdminNavGroupDef {
  labelKey: string;
  items: AdminNavItemDef[];
}

export const ADMIN_NAV_GROUPS: AdminNavGroupDef[] = [
  {
    labelKey: "admin.nav.group.overview",
    items: [
      {
        href: "/admin",
        labelKey: "admin.nav.today",
        icon: HomeIcon,
        exact: true,
      },
    ],
  },
  {
    labelKey: "admin.nav.group.people",
    items: [
      {
        href: "/admin/users",
        labelKey: "admin.nav.users",
        icon: UsersIcon,
      },
      {
        href: "/admin/courses",
        labelKey: "admin.nav.courses",
        icon: BookOpenIcon,
      },
      {
        href: "/admin/certificates",
        labelKey: "admin.nav.certificates",
        icon: MedalIcon,
        badgeKey: "certificates",
      },
    ],
  },
  {
    labelKey: "admin.nav.group.revenue",
    items: [
      {
        href: "/admin/orders",
        labelKey: "admin.nav.orders",
        icon: CreditCardIcon,
        badgeKey: "orders",
      },
      {
        href: "/admin/plans",
        labelKey: "admin.nav.plans",
        icon: CrownIcon,
      },
      {
        href: "/admin/discounts",
        labelKey: "admin.nav.discounts",
        icon: TagIcon,
      },
    ],
  },
  {
    labelKey: "admin.nav.group.comms",
    items: [
      {
        href: "/admin/notifications",
        labelKey: "admin.nav.notifications",
        icon: MegaphoneIcon,
      },
    ],
  },
  {
    labelKey: "admin.nav.group.system",
    items: [
      {
        href: "/admin/audits",
        labelKey: "admin.nav.audits",
        icon: FileIcon,
      },
      {
        href: "/admin/health",
        labelKey: "admin.nav.health",
        icon: ActivityIcon,
        badgeKey: "health",
      },
    ],
  },
];

export function isAdminNavActive(item: AdminNavItemDef, pathname: string): boolean {
  if (item.exact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
