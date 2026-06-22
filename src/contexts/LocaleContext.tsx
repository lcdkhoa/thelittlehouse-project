"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  normalizeLocale,
  type Locale,
} from "@/i18n/config";
import { getMessages, translate, type TranslateParams } from "@/i18n";

export type { Locale };

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  /** Translate a dotted message key, with optional `{placeholder}` params. */
  t: (key: string, params?: TranslateParams) => string;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: (key) => key,
});

/**
 * Locale provider. `initialLocale` comes from the server (cookie) so the first
 * client render matches SSR — no hydration mismatch, no flash. Switching writes
 * the cookie and refreshes so Server Components re-render in the new language.
 */
export function LocaleProvider({
  children,
  initialLocale,
}: {
  children: ReactNode;
  initialLocale?: Locale;
}) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<Locale>(normalizeLocale(initialLocale));

  const setLocale = useCallback(
    (next: Locale) => {
      setLocaleState(next);
      if (typeof document !== "undefined") {
        document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
      }
      // Re-render Server Components (course list, dashboards…) in the new language.
      router.refresh();
    },
    [router],
  );

  const t = useCallback(
    (key: string, params?: TranslateParams) => translate(getMessages(locale), key, params),
    [locale],
  );

  const value = useMemo<LocaleContextValue>(
    () => ({ locale, setLocale, t }),
    [locale, setLocale, t],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

/** Full locale state (locale + setter + translator). */
export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}

/** Ergonomic hook for translating in client components: `const { t } = useTranslation()`. */
export function useTranslation(): LocaleContextValue {
  return useContext(LocaleContext);
}
