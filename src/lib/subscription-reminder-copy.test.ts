import { describe, expect, it } from "vitest";
import { en } from "@/i18n/messages/en";
import { vi } from "@/i18n/messages/vi";
import { addDays } from "@/lib/subscription-core";
import {
  buildExpiryNotification,
  expiryCopy,
  expiryEmailCopy,
  formatVnDate,
  type ExpiryNoticeStage,
} from "./subscription-reminder-copy";

const E = new Date("2026-12-01T00:00:00.000Z");
const GRACE_END = addDays(E, 7);

describe("formatVnDate", () => {
  it("formats UTC evening into next-day dd/mm/yyyy in Asia/Ho_Chi_Minh", () => {
    expect(formatVnDate(new Date("2026-11-30T20:00:00.000Z"))).toBe("01/12/2026");
  });
});

describe("expiryCopy", () => {
  const stages: ExpiryNoticeStage[] = ["T7", "T3", "T1", "GRACE_START", "GRACE_LAST", "EXPIRED"];
  const locales = [
    ["vi", vi.notifications.expiry],
    ["en", en.notifications.expiry],
  ] as const;

  it.each(stages.flatMap((stage) => locales.map(([loc, m]) => [stage, loc, m] as const)))(
    "stage %s (%s) interpolates all placeholders",
    (stage, _loc, m) => {
      const res = expiryCopy(
        {
          stage,
          tierName: "PREMIUM",
          expiresAt: E,
          graceEndsAt: GRACE_END,
        },
        m,
      );
      expect(res.title.length).toBeGreaterThan(0);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.title).not.toContain("{");
      expect(res.body).not.toContain("{");
    },
  );

  it("GRACE_START includes both expiresAt and graceEndsAt in body", () => {
    const res = expiryCopy(
      {
        stage: "GRACE_START",
        tierName: "PREMIUM",
        expiresAt: E,
        graceEndsAt: GRACE_END,
      },
      vi.notifications.expiry,
    );
    expect(res.body).toContain("01/12/2026");
    expect(res.body).toContain("08/12/2026");
  });

  it("includes usage only when seatsUsed > freeSeatLimit or privateCourses > 0", () => {
    const overSeats = expiryCopy(
      {
        stage: "T7",
        tierName: "PREMIUM",
        expiresAt: E,
        graceEndsAt: GRACE_END,
        usage: { seatsUsed: 40, freeSeatLimit: 15, privateCourses: 0 },
      },
      vi.notifications.expiry,
    );
    expect(overSeats.usage).toContain("40");
    expect(overSeats.usage).toContain("15");

    const hasPrivate = expiryCopy(
      {
        stage: "T7",
        tierName: "PREMIUM",
        expiresAt: E,
        graceEndsAt: GRACE_END,
        usage: { seatsUsed: 5, freeSeatLimit: 15, privateCourses: 2 },
      },
      vi.notifications.expiry,
    );
    expect(hasPrivate.usage).toContain("2");

    const underAll = expiryCopy(
      {
        stage: "T7",
        tierName: "PREMIUM",
        expiresAt: E,
        graceEndsAt: GRACE_END,
        usage: { seatsUsed: 5, freeSeatLimit: 15, privateCourses: 0 },
      },
      vi.notifications.expiry,
    );
    expect(underAll.usage).toBeNull();

    const omitted = expiryCopy(
      {
        stage: "T7",
        tierName: "PREMIUM",
        expiresAt: E,
        graceEndsAt: GRACE_END,
      },
      vi.notifications.expiry,
    );
    expect(omitted.usage).toBeNull();
  });
});

describe("buildExpiryNotification", () => {
  it("combines vi and en into title/body separated by ' / ' and appends usage", () => {
    const note = buildExpiryNotification({
      stage: "T7",
      tierName: "PREMIUM",
      expiresAt: E,
      graceEndsAt: GRACE_END,
      usage: { seatsUsed: 40, freeSeatLimit: 15, privateCourses: 1 },
    });
    expect(note.title).toMatch(/^Gói PREMIUM sắp hết hạn \/ .+PREMIUM/);
    expect(note.body).toContain(" / ");
    expect(note.body).toContain("40");
  });
});

describe("expiryEmailCopy", () => {
  it("uses localized renewEmailCta in both vi and en for active/grace reminders", () => {
    const input = {
      stage: "T3" as const,
      tierName: "PREMIUM",
      expiresAt: E,
      graceEndsAt: GRACE_END,
    };
    const viCopy = expiryEmailCopy(input, vi.notifications.expiry);
    const enCopy = expiryEmailCopy(input, en.notifications.expiry);

    expect(viCopy.ctaLabel).toBe("Gia hạn gói");
    expect(enCopy.ctaLabel).toBe("Renew plan");
  });
});
