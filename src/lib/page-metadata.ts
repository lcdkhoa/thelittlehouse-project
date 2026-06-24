import "server-only";

import type { Metadata } from "next";
import { SITE_NAME, SITE_TITLE } from "@/configs/constants";
import { getT } from "@/i18n/server";

/** Root title template: child pages set `title` only; `%s | SiteName` is applied. */
export const rootMetadata: Metadata = {
  title: {
    template: `%s | ${SITE_NAME}`,
    default: SITE_TITLE,
  },
};

/** Localized page title from an i18n key. */
export async function pageTitleFromKey(key: string): Promise<Metadata> {
  const t = await getT();
  return { title: t(key) };
}

/** Page title from a dynamic label (course/lesson/user name, etc.). */
export async function pageTitleFromLabel(
  label: string,
  fallbackKey?: string,
): Promise<Metadata> {
  const trimmed = label.trim();
  if (trimmed) return { title: trimmed };
  if (fallbackKey) return pageTitleFromKey(fallbackKey);
  return { title: SITE_TITLE };
}
