"use client";

import { useLocale, type Locale } from "@/contexts/LocaleContext";
import type { ReactNode } from "react";

interface LocaleContentProps {
  locale: Locale;
  children: ReactNode;
}

/**
 * MDX wrapper — renders children only when current locale matches.
 * Usage in .mdx files:
 *   <LocaleContent locale="en">English content here</LocaleContent>
 *   <LocaleContent locale="vi">Nội dung tiếng Việt</LocaleContent>
 */
export default function LocaleContent({ locale, children }: LocaleContentProps) {
  const { locale: currentLocale } = useLocale();

  if (currentLocale !== locale) return null;

  return <>{children}</>;
}
