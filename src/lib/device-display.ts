/**
 * Presentation helpers for the account "devices" surfaces: IP masking and a
 * compact, locale-aware "last active" timestamp. Pure functions — no React and
 * no i18n runtime (the four words live here so the formatter stays pure).
 */

const LAST_ACTIVE_WORDS = {
  vi: { today: "Hôm nay", yesterday: "Hôm qua" },
  en: { today: "Today", yesterday: "Yesterday" },
} as const;

const IPV4_MAPPED_PREFIX = "::ffff:";
const DAY_MS = 24 * 60 * 60 * 1000;

function isOctet(part: string): boolean {
  return /^\d{1,3}$/.test(part) && Number(part) <= 255;
}

export function maskIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const value = ip.trim();
  if (!value) return null;

  const ipv4 = value.toLowerCase().startsWith(IPV4_MAPPED_PREFIX)
    ? value.slice(IPV4_MAPPED_PREFIX.length)
    : value;
  const octets = ipv4.split(".");
  if (octets.length === 4 && octets.every(isOctet)) {
    return `${octets[0]}.${octets[1]}.x.x`;
  }

  if (value.includes(":") && /^[0-9a-fA-F:]+$/.test(value)) {
    const groups = value.split(":").filter((group) => group.length > 0);
    if (groups.length < 2) return null;
    return `${groups[0]}:${groups[1]}:…`;
  }

  return null;
}

export function formatLastActive(at: Date, now: Date, locale: "vi" | "en"): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  const words = LAST_ACTIVE_WORDS[locale];

  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);

  if (dayDiff === 0) return `${words.today}, ${time}`;
  if (dayDiff === 1) return `${words.yesterday}, ${time}`;

  return locale === "vi"
    ? `${pad(at.getDate())}/${pad(at.getMonth() + 1)}, ${time}`
    : `${pad(at.getMonth() + 1)}/${pad(at.getDate())}, ${time}`;
}
