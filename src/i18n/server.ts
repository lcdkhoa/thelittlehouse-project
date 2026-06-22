// ─── Server-side i18n ─────────────────────────────────────────────────────────
// Resolve the active locale + a translator inside Server Components and route
// handlers by reading the locale cookie. Pairs with the client `useTranslation`.
import "server-only";

import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, normalizeLocale, type Locale } from "./config";
import { createTranslator, type Translator } from "./index";

/** Active locale from the cookie (Server Component / server action context). */
export async function getLocale(): Promise<Locale> {
  try {
    const value = (await cookies()).get(LOCALE_COOKIE)?.value;
    return normalizeLocale(value);
  } catch {
    return DEFAULT_LOCALE;
  }
}

/** Translator for a Server Component / server action. */
export async function getT(): Promise<Translator> {
  return createTranslator(await getLocale());
}

/** Active locale from a NextRequest (route handlers / middleware). */
export function getRequestLocale(req: NextRequest): Locale {
  return normalizeLocale(req.cookies.get(LOCALE_COOKIE)?.value);
}

/** Translator for a route handler. */
export function getRequestT(req: NextRequest): Translator {
  return createTranslator(getRequestLocale(req));
}
