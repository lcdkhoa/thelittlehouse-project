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

interface ZoneParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function getPartsInZone(date: Date, timeZone: string): ZoneParts {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = dtf.formatToParts(date);
  const get = (type: string) => {
    const val = parts.find((p) => p.type === type)?.value ?? "0";
    return parseInt(val, 10);
  };
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour") % 24,
    minute: get("minute"),
  };
}

export function formatLastActive(
  at: Date,
  now: Date,
  locale: "vi" | "en",
  timeZone?: string,
): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const words = LAST_ACTIVE_WORDS[locale];

  if (timeZone) {
    const atParts = getPartsInZone(at, timeZone);
    const nowParts = getPartsInZone(now, timeZone);

    const time = `${pad(atParts.hour)}:${pad(atParts.minute)}`;
    const atDay = Date.UTC(atParts.year, atParts.month - 1, atParts.day);
    const nowDay = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day);
    const dayDiff = Math.round((nowDay - atDay) / DAY_MS);

    if (dayDiff === 0) return `${words.today}, ${time}`;
    if (dayDiff === 1) return `${words.yesterday}, ${time}`;

    return locale === "vi"
      ? `${pad(atParts.day)}/${pad(atParts.month)}, ${time}`
      : `${pad(atParts.month)}/${pad(atParts.day)}, ${time}`;
  }

  const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`;

  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);

  if (dayDiff === 0) return `${words.today}, ${time}`;
  if (dayDiff === 1) return `${words.yesterday}, ${time}`;

  return locale === "vi"
    ? `${pad(at.getDate())}/${pad(at.getMonth() + 1)}, ${time}`
    : `${pad(at.getMonth() + 1)}/${pad(at.getDate())}, ${time}`;
}
