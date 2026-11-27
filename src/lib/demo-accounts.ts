import "server-only";
import { randomBytes } from "crypto";
import { subscriptionPhase } from "@/lib/subscription-core";

export type DemoRole = "teacher" | "student";

export const DEMO_ACCOUNT_DOMAIN = "ngoinhanho.com.vn";
export const DEMO_ACCOUNT_MAX_PER_ROLE = 99;

export const DEMO_TIER_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

export type DemoTierPatch = { tier: "ultra"; tierStartedAt?: Date; tierExpiresAt: Date };

/** Bản vá gói cho giáo viên demo ở lần đăng nhập thật đầu tiên; null = giữ nguyên. */
export function demoTeacherTierPatch(
  user: {
    role: string | null | undefined;
    tier: string | null | undefined;
    tierExpiresAt: Date | null | undefined;
  },
  now: Date,
): DemoTierPatch | null {
  if (user.role !== "teacher") return null;
  const target = new Date(now.getTime() + DEMO_TIER_DAYS * DAY_MS);
  const phase = subscriptionPhase(user.tier, user.tierExpiresAt, now);
  if (phase !== "active") {
    return { tier: "ultra", tierStartedAt: now, tierExpiresAt: target };
  }
  if (user.tier === "ultra" && user.tierExpiresAt) {
    return user.tierExpiresAt.getTime() < target.getTime()
      ? { tier: "ultra", tierExpiresAt: target }
      : null;
  }
  return null;
}

const PREFIX: Record<DemoRole, string> = { teacher: "giaovien", student: "hocsinh" };
const DISPLAY_LABEL: Record<DemoRole, string> = {
  teacher: "Giáo viên demo",
  student: "Học sinh demo",
};

const escapedDomain = DEMO_ACCOUNT_DOMAIN.replace(/\./g, "\\.");

export function demoEmailPrefix(role: DemoRole): string {
  return PREFIX[role];
}

/** Số thứ tự trong 1 email demo hợp lệ cho ĐÚNG role đó; null nếu không khớp mẫu. */
export function parseDemoNumber(email: string, role: DemoRole): number | null {
  const re = new RegExp(`^${PREFIX[role]}(\\d+)@${escapedDomain}$`, "i");
  const match = re.exec(email);
  return match ? Number.parseInt(match[1], 10) : null;
}

/** `count` số thứ tự tiếp theo, tiếp nối số lớn nhất đang có cho đúng role. */
export function nextDemoNumbers(existingEmails: string[], role: DemoRole, count: number): number[] {
  const max = existingEmails.reduce((acc, email) => {
    const n = parseDemoNumber(email, role);
    return n !== null && n > acc ? n : acc;
  }, 0);
  return Array.from({ length: count }, (_, i) => max + i + 1);
}

export function demoEmail(role: DemoRole, number: number): string {
  return `${PREFIX[role]}${String(number).padStart(2, "0")}@${DEMO_ACCOUNT_DOMAIN}`;
}

export function demoName(role: DemoRole, number: number): string {
  return `${DISPLAY_LABEL[role]} ${String(number).padStart(2, "0")}`;
}

/** 12 ký tự base64url (~72 bit) — hiện ra đúng 1 lần lúc tạo, không lưu lại. */
export function generateDemoPassword(): string {
  return randomBytes(9).toString("base64url");
}
