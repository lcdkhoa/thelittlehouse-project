"use client";

import SectionNav from "@/components/SectionNav";
import {
  BookOpenIcon,
  CheckCircleIcon,
  StickyNoteIcon,
  MedalIcon,
} from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

const ICON_SIZE = 16;

/** My Learning area sub-nav. Mirrors AccountNav/AdminNav: binds the shared
 *  SectionNav to the /my-learning sub-routes + their i18n labels. */
export default function MyLearningNav() {
  const { t } = useTranslation();

  return (
    <SectionNav
      scope={t("myLearning.title")}
      items={[
        {
          href: "/my-learning",
          label: t("myLearning.tabs.inProgress"),
          icon: <BookOpenIcon size={ICON_SIZE} />,
        },
        {
          href: "/my-learning/completed",
          label: t("myLearning.tabs.completed"),
          icon: <CheckCircleIcon size={ICON_SIZE} />,
        },
        {
          href: "/my-learning/notes",
          label: t("myLearning.tabs.notes"),
          icon: <StickyNoteIcon size={ICON_SIZE} />,
        },
        {
          href: "/my-learning/certificates",
          label: t("myLearning.tabs.certificates"),
          icon: <MedalIcon size={ICON_SIZE} />,
        },
      ]}
    />
  );
}
