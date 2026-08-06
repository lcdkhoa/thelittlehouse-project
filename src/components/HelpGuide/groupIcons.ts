import type { ComponentType } from "react";
import {
  BookOpenIcon,
  ChatIcon,
  ClipboardCheckIcon,
  CreditCardIcon,
  CrownIcon,
  ListCheckIcon,
  PaletteIcon,
  PublishIcon,
  RestoreIcon,
  type IconProps,
} from "@/components/icons";

export type IconComponent = ComponentType<IconProps>;

/** Keyed by `HelpGroupMeta.slug` (src/lib/help-content.ts). */
export const GROUP_ICONS: Record<string, IconComponent> = {
  getStarted: PublishIcon,
  authoring: BookOpenIcon,
  quiz: ListCheckIcon,
  grading: ClipboardCheckIcon,
  classroom: ChatIcon,
  certificates: CrownIcon,
  appearance: PaletteIcon,
  billing: CreditCardIcon,
  backup: RestoreIcon,
};
