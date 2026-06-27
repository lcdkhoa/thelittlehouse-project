"use client";

import SectionNav from "@/components/SectionNav";
import { useTranslation } from "@/contexts/LocaleContext";

/** Account area sub-nav. Mirrors AdminNav/TeachNav: binds the shared SectionNav
 *  to the /account sub-routes + their i18n labels. */
export default function AccountNav() {
  const { t } = useTranslation();

  return (
    <SectionNav
      scope={t("account.tabs.account")}
      items={[
        { href: "/account", label: t("account.profile.title") },
        { href: "/account/payment", label: t("account.tabs.payment") },
        { href: "/account/communications", label: t("account.tabs.communication") },
        { href: "/account/notes", label: t("account.tabs.notes") },
        { href: "/account/certificates", label: t("account.tabs.certificates") },
      ]}
    />
  );
}
