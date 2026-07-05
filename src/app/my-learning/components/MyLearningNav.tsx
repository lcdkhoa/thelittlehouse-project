"use client";

import SectionNav from "@/components/SectionNav";
import { useTranslation } from "@/contexts/LocaleContext";

/** My Learning area sub-nav. Mirrors AccountNav/AdminNav: binds the shared
 *  SectionNav to the /my-learning sub-routes + their i18n labels. */
export default function MyLearningNav() {
  const { t } = useTranslation();

  return (
    <SectionNav
      scope={t("myLearning.title")}
      items={[
        { href: "/my-learning", label: t("myLearning.tabs.inProgress") },
        { href: "/my-learning/completed", label: t("myLearning.tabs.completed") },
        { href: "/my-learning/notes", label: t("myLearning.tabs.notes") },
        { href: "/my-learning/certificates", label: t("myLearning.tabs.certificates") },
      ]}
    />
  );
}
