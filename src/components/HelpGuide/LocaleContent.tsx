"use client";

import type { ReactNode } from "react";
import { useLocale, type Locale } from "@/contexts/LocaleContext";

interface LocaleContentProps {
  locale: Locale;
  children: ReactNode;
}

/**
 * MDX-only helper — renders children only when the current locale matches.
 * Usage inside a `.mdx` file: `<LocaleContent locale="en">...</LocaleContent>`.
 */
export default function LocaleContent({ locale, children }: LocaleContentProps) {
  const { locale: currentLocale } = useLocale();
  if (currentLocale !== locale) return null;
  return <>{children}</>;
}
