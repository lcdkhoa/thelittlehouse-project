import type { ComponentType } from "react";
import {
  BookOpenIcon,
  ChatIcon,
  ClipboardCheckIcon,
  CreditCardIcon,
  CrownIcon,
  FolderIcon,
  GraduationCapIcon,
  ListCheckIcon,
  PaletteIcon,
  PublishIcon,
  RestoreIcon,
  UserCircleIcon,
  type IconProps,
} from "@/components/icons";

export type IconComponent = ComponentType<IconProps>;

/** Keyed by `HelpGroupMeta.slug` (src/lib/help-content.ts). */
export const GROUP_ICONS: Record<string, IconComponent> = {
  // Teacher topics
  getStarted: PublishIcon,
  authoring: BookOpenIcon,
  quiz: ListCheckIcon,
  grading: ClipboardCheckIcon,
  multimedia: FolderIcon,
  classroom: ChatIcon,
  certificates: CrownIcon,
  appearance: PaletteIcon,
  billing: CreditCardIcon,
  backup: RestoreIcon,
  // Student topics
  studentGetStarted: GraduationCapIcon,
  studentLearning: BookOpenIcon,
  studentQuizGrading: ListCheckIcon,
  studentClassroom: ChatIcon,
  studentCertificatesProfile: UserCircleIcon,
};
