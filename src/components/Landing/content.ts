import type { Locale } from "@/contexts/LocaleContext";

/** Default mascot loop clip. */
export const DEFAULT_CLIP = "/clips/hi.webm";

// ── Copy ──────────────────────────────────────────────────────────────────────

type GreetingKey = "morning" | "afternoon" | "evening" | "night";

interface LandingStrings {
  cta: string;
  subline: string;
  welcome: string; // shown until the clock mounts
  greeting: Record<GreetingKey, string>;
  dateLocale: string;
}

export const LANDING_COPY: Record<Locale, LandingStrings> = {
  en: {
    cta: "Sign in",
    subline: "Your study space is ready when you are.",
    welcome: "Welcome.",
    greeting: {
      morning: "Good morning.",
      afternoon: "Good afternoon.",
      evening: "Good evening.",
      night: "Still up?",
    },
    dateLocale: "en-GB",
  },
  vi: {
    cta: "Đăng nhập",
    subline: "Không gian học sẵn sàng khi bạn sẵn sàng.",
    welcome: "Chào mừng.",
    greeting: {
      morning: "Chào buổi sáng.",
      afternoon: "Chào buổi chiều.",
      evening: "Chào buổi tối.",
      night: "Khuya rồi nhỉ?",
    },
    dateLocale: "vi-VN",
  },
};

export function greetingFor(hour: number, locale: Locale): string {
  let key: GreetingKey;
  if (hour >= 5 && hour < 12) key = "morning";
  else if (hour >= 12 && hour < 18) key = "afternoon";
  else if (hour >= 18 && hour < 22) key = "evening";
  else key = "night";
  return LANDING_COPY[locale].greeting[key];
}
