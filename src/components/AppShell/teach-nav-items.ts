import type { RailGroup, RailItem } from "@/components/AppShell/rail/types";
import {
  BookOpenIcon,
  ChartBarIcon,
  ClipboardCheckIcon,
  HomeIcon,
  ImageIcon,
  UsersIcon,
} from "@/components/icons";

export const TEACH_NAV_GROUPS: RailGroup[] = [
  {
    labelKey: "teach.nav.group.teaching",
    items: [
      { href: "/teach", labelKey: "teach.nav.today", icon: HomeIcon },
      { href: "/teach/courses", labelKey: "teach.nav.courses", icon: BookOpenIcon },
      { href: "/teach/classroom", labelKey: "teach.hub.navLabel", icon: UsersIcon },
    ],
  },
  {
    labelKey: "teach.nav.group.materials",
    items: [
      { href: "/teach/questions", labelKey: "teach.bank.link", icon: ClipboardCheckIcon },
      { href: "/teach/multimedia", labelKey: "teach.nav.media", icon: ImageIcon },
    ],
  },
  {
    labelKey: "teach.nav.group.plan",
    items: [{ href: "/teach/usage", labelKey: "teach.usage.title", icon: ChartBarIcon }],
  },
];

export const TEACH_NAV_ITEMS: RailItem[] = TEACH_NAV_GROUPS.flatMap((group) => group.items);

export function teachActiveHref(pathname: string): string | null {
  const best = TEACH_NAV_ITEMS.reduce((acc, it) => {
    let matches = false;
    if (it.href === "/teach") {
      matches = pathname === "/teach";
    } else if (it.href === "/teach/courses") {
      matches =
        pathname === "/teach/courses" ||
        pathname.startsWith("/teach/courses/") ||
        pathname === "/teach/lessons" ||
        pathname.startsWith("/teach/lessons/");
    } else {
      matches = pathname === it.href || pathname.startsWith(`${it.href}/`);
    }
    return matches && it.href.length > acc.length ? it.href : acc;
  }, "");
  return best || null;
}
