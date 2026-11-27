import { en } from "@/i18n/messages/en";
import { vi } from "@/i18n/messages/vi";
import type { ExpiryReminderStage } from "@/lib/subscription-core";

export type ExpiryNoticeStage = ExpiryReminderStage | "EXPIRED";

export interface ExpiryUsage {
  seatsUsed: number;
  freeSeatLimit: number;
  privateCourses: number;
}

export interface ExpiryCopyInput {
  stage: ExpiryNoticeStage;
  tierName: string;
  expiresAt: Date;
  graceEndsAt: Date;
  usage?: ExpiryUsage | null;
}

type ExpiryMessages = (typeof vi)["notifications"]["expiry"];

function interpolate(template: string, vars: Record<string, string | number>): string {
  let out = template;
  for (const [key, value] of Object.entries(vars)) {
    out = out.replaceAll(`{${key}}`, String(value));
  }
  return out;
}

/** Format date as dd/mm/yyyy in Vietnam timezone (cron runs in UTC). */
export function formatVnDate(d: Date): string {
  return d.toLocaleDateString("vi-VN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

function pickTemplates(
  stage: ExpiryNoticeStage,
  m: ExpiryMessages,
): { title: string; body: string } {
  switch (stage) {
    case "T7":
    case "T3":
    case "T1":
      return { title: m.title, body: m.body };
    case "GRACE_START":
      return { title: m.graceStartTitle, body: m.graceStartBody };
    case "GRACE_LAST":
      return { title: m.graceLastTitle, body: m.graceLastBody };
    case "EXPIRED":
      return { title: m.expiredTitle, body: m.expiredBody };
  }
}

/** Build localized expiry copy (and optional teacher usage line) for one locale table. */
export function expiryCopy(
  input: ExpiryCopyInput,
  m: ExpiryMessages,
): { title: string; body: string; usage: string | null } {
  const vars = {
    tier: input.tierName,
    date: formatVnDate(input.expiresAt),
    graceEnd: formatVnDate(input.graceEndsAt),
  };
  const tpl = pickTemplates(input.stage, m);
  const u = input.usage;
  const usage =
    u && (u.seatsUsed > u.freeSeatLimit || u.privateCourses > 0)
      ? interpolate(m.usage, {
          seatsUsed: u.seatsUsed,
          freeSeatLimit: u.freeSeatLimit,
          privateCourses: u.privateCourses,
        })
      : null;

  return {
    title: interpolate(tpl.title, vars),
    body: interpolate(tpl.body, vars),
    usage,
  };
}

/** Build localized email copy for expiry/grace reminders; EXPIRED emails omit usage and renew wording. */
export function expiryEmailCopy(
  input: ExpiryCopyInput,
  m: ExpiryMessages,
): { title: string; body: string; usage: string | null; ctaLabel: string; footer: string } {
  if (input.stage === "EXPIRED") {
    const vars = {
      tier: input.tierName,
      date: formatVnDate(input.expiresAt),
      graceEnd: formatVnDate(input.graceEndsAt),
    };
    return {
      title: interpolate(m.expiredTitle, vars),
      body: interpolate(m.expiredEmailBody, vars),
      usage: null,
      ctaLabel: m.expiredEmailCta,
      footer: m.footerEnded,
    };
  }
  const copy = expiryCopy(input, m);
  return {
    ...copy,
    ctaLabel: m.renewEmailCta,
    footer: m.footerActive,
  };
}

/** Bilingual "vi / en" notification payload; appends usage after a space when present. */
export function buildExpiryNotification(input: ExpiryCopyInput): { title: string; body: string } {
  const copyVi = expiryCopy(input, vi.notifications.expiry);
  const copyEn = expiryCopy(input, en.notifications.expiry);
  const bodyVi = copyVi.usage ? `${copyVi.body} ${copyVi.usage}` : copyVi.body;
  const bodyEn = copyEn.usage ? `${copyEn.body} ${copyEn.usage}` : copyEn.body;
  return {
    title: `${copyVi.title} / ${copyEn.title}`,
    body: `${bodyVi} / ${bodyEn}`,
  };
}
