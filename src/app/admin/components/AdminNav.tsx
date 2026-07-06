"use client";

import SectionNav from "@/components/SectionNav";
import { useTranslation } from "@/contexts/LocaleContext";

/** Admin console sub-nav (Users / Courses / Notifications). Thin wrapper that
 *  binds the shared SectionNav to the admin area + its i18n labels. */
export default function AdminNav() {
  const { t } = useTranslation();

  return (
    <SectionNav
      scope={t("admin.title")}
      items={[
        { href: "/admin/users", label: t("admin.nav.users") },
        { href: "/admin/courses", label: t("admin.nav.courses") },
        { href: "/admin/notifications", label: t("admin.nav.notifications") },
        { href: "/admin/plans", label: t("admin.nav.plans") },
        { href: "/admin/discounts", label: t("admin.nav.discounts") },
        { href: "/admin/orders", label: t("admin.nav.orders") },
        { href: "/admin/certificates", label: t("admin.nav.certificates") },
        { href: "/admin/course-backup-logs", label: t("admin.nav.courseBackupLogs") },
      ]}
    />
  );
}
