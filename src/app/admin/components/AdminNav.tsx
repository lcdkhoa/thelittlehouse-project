"use client";

import SectionNav from "@/components/SectionNav";
import {
  UsersIcon,
  BookOpenIcon,
  MegaphoneIcon,
  StackIcon,
  TagIcon,
  CreditCardIcon,
  MedalIcon,
  ClipboardCheckIcon,
} from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

const ICON_SIZE = 16;

/** Admin console sub-nav (Users / Courses / Notifications). Thin wrapper that
 *  binds the shared SectionNav to the admin area + its i18n labels. */
export default function AdminNav() {
  const { t } = useTranslation();

  return (
    <SectionNav
      scope={t("admin.title")}
      items={[
        {
          href: "/admin/users",
          label: t("admin.nav.users"),
          icon: <UsersIcon size={ICON_SIZE} />,
        },
        {
          href: "/admin/courses",
          label: t("admin.nav.courses"),
          icon: <BookOpenIcon size={ICON_SIZE} />,
        },
        {
          href: "/admin/notifications",
          label: t("admin.nav.notifications"),
          icon: <MegaphoneIcon size={ICON_SIZE} />,
        },
        {
          href: "/admin/plans",
          label: t("admin.nav.plans"),
          icon: <StackIcon size={ICON_SIZE} />,
        },
        {
          href: "/admin/discounts",
          label: t("admin.nav.discounts"),
          icon: <TagIcon size={ICON_SIZE} />,
        },
        {
          href: "/admin/orders",
          label: t("admin.nav.orders"),
          icon: <CreditCardIcon size={ICON_SIZE} />,
        },
        {
          href: "/admin/certificates",
          label: t("admin.nav.certificates"),
          icon: <MedalIcon size={ICON_SIZE} />,
        },
        {
          href: "/admin/audits",
          label: t("admin.nav.audits"),
          icon: <ClipboardCheckIcon size={ICON_SIZE} />,
        },
      ]}
    />
  );
}
