"use client";

import SectionNav from "@/components/SectionNav";
import { useTranslation } from "@/contexts/LocaleContext";

/** Teacher area sub-nav. Mirrors AdminNav: binds the shared SectionNav to the
 *  /teach area + its i18n labels. Today only "Khoá học" (course/lesson
 *  management); a "Học viên" (students) tab will be added when that page lands. */
export default function TeachNav() {
  const { t } = useTranslation();

  return (
    <SectionNav
      scope={t("teach.title")}
      items={[
        { href: "/teach", label: t("teach.nav.courses") },
        { href: "/teach/questions", label: t("teach.bank.link") },
        { href: "/teach/students", label: t("teach.nav.students") },
      ]}
    />
  );
}
