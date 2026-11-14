import {
  BookOpenIcon,
  ChartBarIcon,
  ClipboardCheckIcon,
  HomeIcon,
  ImageIcon,
  UsersIcon,
} from "@/components/icons";
import type { ComponentType } from "react";

export interface TeachNavItemDef {
  href: string;
  labelKey: string;
  icon: ComponentType<{ size?: number }>;
}

export const TEACH_NAV_ITEMS: TeachNavItemDef[] = [
  { href: "/teach", labelKey: "teach.nav.today", icon: HomeIcon },
  { href: "/teach/courses", labelKey: "teach.nav.courses", icon: BookOpenIcon },
  { href: "/teach/classroom", labelKey: "teach.hub.navLabel", icon: UsersIcon },
  { href: "/teach/questions", labelKey: "teach.bank.link", icon: ClipboardCheckIcon },
  { href: "/teach/multimedia", labelKey: "teach.nav.media", icon: ImageIcon },
  { href: "/teach/usage", labelKey: "teach.usage.title", icon: ChartBarIcon },
];
