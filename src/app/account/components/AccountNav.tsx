"use client";

import { useBrand } from "@/brands/BrandContext";
import ModernSectionNav from "@/components/ModernSectionNav";
import { CreditCardIcon, GearIcon, LockIcon, MegaphoneIcon, PaletteIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

const ICON_SIZE = 16;

/** Account area sub-nav. Mirrors AdminNav: binds the shared ModernSectionNav
 *  to the /account sub-routes + their i18n labels. */
export default function AccountNav() {
  const { t } = useTranslation();
  const { flags } = useBrand();

  return (
    <ModernSectionNav
      scope={t("account.tabs.account")}
      items={[
        {
          href: "/account",
          label: t("account.profile.title"),
          icon: <GearIcon size={ICON_SIZE} />,
        },
        // White-label brands hide billing surfaces (D-154).
        ...(flags.billing
          ? [
              {
                href: "/account/subscription",
                label: t("account.tabs.payment"),
                shortLabel: t("account.tabs.paymentShort"),
                icon: <CreditCardIcon size={ICON_SIZE} />,
              },
            ]
          : []),
        // Giao diện không phải billing — cổng tier đã gỡ (D-356 A1), nên tab này
        // nằm NGOÀI nhánh `flags.billing` và hiện cho cả thương hiệu nhãn trắng.
        {
          href: "/account/theme",
          label: t("themes.page.title"),
          icon: <PaletteIcon size={ICON_SIZE} />,
        },
        {
          href: "/account/communications",
          label: t("account.tabs.communication"),
          icon: <MegaphoneIcon size={ICON_SIZE} />,
        },
        {
          href: "/account/security",
          label: t("account.tabs.security"),
          icon: <LockIcon size={ICON_SIZE} />,
        },
      ]}
    />
  );
}
