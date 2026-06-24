// ─── Landing content + weather→clip mapping ──────────────────────────────────
// The signed-out root page. The mascot is a looping video; the visitor's real
// weather (src/hooks/useWeather) only picks which clip plays. Copy lives here so
// EN/VI stay in sync. The only controls are sign-in and language.

import type { Locale } from "@/contexts/LocaleContext";
import type { WeatherCondition } from "@/hooks/useWeather";

/** Fallback clip — also used while weather is loading or a specific clip 404s. */
export const DEFAULT_CLIP = "/clips/hi.webm";

/** Weather conditions we ship a dedicated clip for (file: hi-<condition>.mp4). */
export const WEATHER_CLIPS: readonly WeatherCondition[] = [
  "clear",
  "partly_cloudy",
  "cloudy",
  "rainy",
  "thunderstorm",
  "snowy",
  "foggy",
  "windy",
];

/** Resolve the clip URL for a weather condition (null → default). */
export function clipFor(condition: WeatherCondition | null | undefined): string {
  if (!condition) return DEFAULT_CLIP;
  return `/clips/hi-${condition}.webm`;
}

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
