"use client";

import SectionNav from "@/components/SectionNav";
import {
  BookOpenIcon,
  ChartBarIcon,
  ClipboardCheckIcon,
  ImageIcon,
  UsersIcon,
} from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

const ICON_SIZE = 16;

/** Teacher area sub-nav. Mirrors AdminNav: binds the shared SectionNav to the
 *  /teach area + its i18n labels. "Khoá học" is where content is AUTHORED;
 *  "Lớp học" (`/teach/classroom`) is where a class is MANAGED — grading queue,
 *  progress, roster, gradebook. The old standalone "Học viên" tab was folded into
 *  the classroom hub: its one capability the hub lacked — finding a student by
 *  name/email ACROSS classes — is now the search box on `/teach/classroom`, and
 *  `/teach/students` is a redirect kept only for old bookmarks (D-283). */
export default function TeachNav() {
  const { t } = useTranslation();

  return (
    <SectionNav
      scope={t("teach.title")}
      items={[
        { href: "/teach", label: t("teach.nav.courses"), icon: <BookOpenIcon size={ICON_SIZE} /> },
        {
          href: "/teach/classroom",
          label: t("teach.hub.navLabel"),
          icon: <UsersIcon size={ICON_SIZE} />,
        },
        {
          href: "/teach/questions",
          label: t("teach.bank.link"),
          icon: <ClipboardCheckIcon size={ICON_SIZE} />,
        },
        {
          href: "/teach/multimedia",
          label: t("teach.nav.media"),
          icon: <ImageIcon size={ICON_SIZE} />,
        },
        {
          // Metered allowances are only fair if the teacher can see the meter
          // (D-272 P1.3) — so this is a permanent nav entry, not a deep link.
          href: "/teach/usage",
          label: t("teach.usage.title"),
          icon: <ChartBarIcon size={ICON_SIZE} />,
        },
      ]}
    />
  );
}
