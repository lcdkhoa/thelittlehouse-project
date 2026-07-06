"use client";

import { useBrand } from "@/brands/BrandContext";
import SectionNav from "@/components/SectionNav";
import { useTranslation } from "@/contexts/LocaleContext";

/** Account area sub-nav. Mirrors AdminNav/TeachNav: binds the shared SectionNav
 *  to the /account sub-routes + their i18n labels. */
export default function AccountNav() {
  const { t } = useTranslation();
  const { flags } = useBrand();

  return (
    <SectionNav
      scope={t("account.tabs.account")}
      items={[
        { href: "/account", label: t("account.profile.title") },
        // White-label brands hide billing surfaces (D-154).
        ...(flags.billing
          ? [{ href: "/account/subscription", label: t("account.tabs.payment") }]
          : []),
        { href: "/account/communications", label: t("account.tabs.communication") },
      ]}
    />
  );
}
