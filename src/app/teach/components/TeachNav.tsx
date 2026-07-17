"use client";

import SectionNav from "@/components/SectionNav";
import { BookOpenIcon, ClipboardCheckIcon, ImageIcon, UsersIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

const ICON_SIZE = 16;

/** Teacher area sub-nav. Mirrors AdminNav: binds the shared SectionNav to the
 *  /teach area + its i18n labels. Today only "Khoá học" (course/lesson
 *  management); a "Học viên" (students) tab will be added when that page lands. */
export default function TeachNav() {
  const { t } = useTranslation();

  return (
    <SectionNav
      scope={t("teach.title")}
      items={[
        { href: "/teach", label: t("teach.nav.courses"), icon: <BookOpenIcon size={ICON_SIZE} /> },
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
          href: "/teach/students",
          label: t("teach.nav.students"),
          icon: <UsersIcon size={ICON_SIZE} />,
        },
      ]}
    />
  );
}
