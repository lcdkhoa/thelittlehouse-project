import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ getLimitForTier: vi.fn() }));
vi.mock("@/lib/class-seats", () => ({ countSeatsByOwner: vi.fn() }));
vi.mock("@/brands/registry", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/brands/registry")>();
  return { ...actual, getBrand: vi.fn(actual.getBrand) };
});

import { getBrand } from "@/brands/registry";
import { nhaNho } from "@/brands/nha-nho";
import { countSeatsByOwner } from "@/lib/class-seats";
import { sendEmail } from "@/lib/email";
import { getLimitForTier } from "@/lib/entitlements";
import { addDays, graceCutoff } from "@/lib/subscription-core";
import {
  deliverExpiryEmail,
  loadExpiryContext,
  sendExpiryReminders,
  type ExpiryRecipient,
} from "./subscription-reminders";

const NOW = new Date("2026-12-01T02:00:00.000Z");

const mockedCountSeats = vi.mocked(countSeatsByOwner);
const mockedGetLimit = vi.mocked(getLimitForTier);
const mockedSendEmail = vi.mocked(sendEmail);

function makeUser(
  overrides: Partial<
    ExpiryRecipient & {
      expiryReminderFor: Date | null;
      expiryReminderStage: "T7" | "T3" | "T1" | "GRACE_START" | "GRACE_LAST" | null;
    }
  > = {},
) {
  return {
    id: "u1",
    tier: "premium",
    tierExpiresAt: addDays(NOW, 2),
    email: "teacher@example.com",
    name: "Cô Lan",
    role: "teacher",
    brandId: null,
    isDemo: false,
    emailVerified: true,
    expiryReminderFor: null,
    expiryReminderStage: null,
    ...overrides,
  };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(getBrand).mockReturnValue(nhaNho);
  mockedGetLimit.mockResolvedValue(15);
  mockedCountSeats.mockResolvedValue(new Map());
  mockedSendEmail.mockResolvedValue(undefined);
  prismaMock.order.findMany.mockResolvedValue([]);
  prismaMock.course.groupBy.mockResolvedValue([]);
  prismaMock.user.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.notification.create.mockResolvedValue({ id: "n1" });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("loadExpiryContext", () => {
  it("loads renewPath and teacher usage in batch (at most 1 query per source)", async () => {
    const t1 = makeUser({ id: "t1", tier: "premium", role: "teacher" });
    const t2 = makeUser({ id: "t2", tier: "ultra", role: "teacher" });
    const s1 = makeUser({ id: "s1", tier: "premium", role: "student" });

    prismaMock.order.findMany.mockResolvedValue([{ userId: "t1", interval: "YEAR" }]);
    mockedCountSeats.mockResolvedValue(new Map([["t1", 40]]));
    prismaMock.course.groupBy.mockResolvedValue([{ ownerId: "t2", _count: { _all: 3 } }]);

    const ctx = await loadExpiryContext([t1, t2, s1]);

    expect(prismaMock.order.findMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.course.groupBy).toHaveBeenCalledTimes(1);
    expect(mockedCountSeats).toHaveBeenCalledTimes(1);
    expect(mockedGetLimit).toHaveBeenCalledTimes(1);

    expect(ctx.get("t1")).toEqual({
      renewPath: "/upgrade?plan=premium&interval=YEAR",
      usage: { seatsUsed: 40, freeSeatLimit: 15, privateCourses: 0 },
    });
    expect(ctx.get("t2")).toEqual({
      renewPath: "/upgrade?plan=ultra&interval=MONTH",
      usage: { seatsUsed: 0, freeSeatLimit: 15, privateCourses: 3 },
    });
    expect(ctx.get("s1")).toEqual({
      renewPath: "/upgrade?plan=premium&interval=MONTH",
      usage: null,
    });
  });

  it("skips seat and private-course queries when there are only students", async () => {
    const s1 = makeUser({ id: "s1", tier: "premium", role: "student" });

    const ctx = await loadExpiryContext([s1]);

    expect(mockedCountSeats).not.toHaveBeenCalled();
    expect(prismaMock.course.groupBy).not.toHaveBeenCalled();
    expect(mockedGetLimit).not.toHaveBeenCalled();
    expect(ctx.get("s1")).toEqual({
      renewPath: "/upgrade?plan=premium&interval=MONTH",
      usage: null,
    });
  });
});

describe("deliverExpiryEmail", () => {
  it("builds email with NEXT_PUBLIC_APP_URL and returns true on success", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.test/");
    const ok = await deliverExpiryEmail(makeUser(), "T3", {
      renewPath: "/upgrade?plan=premium&interval=YEAR",
      usage: null,
    });
    expect(ok).toBe(true);
    expect(mockedSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "teacher@example.com",
        text: expect.stringContaining("https://app.test/upgrade?plan=premium&interval=YEAR"),
      }),
    );
  });
  it("skips sending email for banned users", async () => {
    const ok = await deliverExpiryEmail(makeUser({ banned: true }), "EXPIRED", {
      renewPath: "/upgrade?plan=premium&interval=MONTH",
      usage: null,
    });
    expect(ok).toBe(false);
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("uses brand hostname when present and points EXPIRED email to /account/subscription", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://fallback.test/");
    vi.mocked(getBrand).mockReturnValue({
      ...nhaNho,
      hostnames: ["x.example"],
    });

    const okT3 = await deliverExpiryEmail(makeUser({ brandId: "x-brand" }), "T3", {
      renewPath: "/upgrade?plan=premium&interval=YEAR",
      usage: null,
    });
    expect(okT3).toBe(true);
    expect(mockedSendEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("https://x.example/upgrade?plan=premium&interval=YEAR"),
      }),
    );

    const okExpired = await deliverExpiryEmail(makeUser({ brandId: "x-brand" }), "EXPIRED", {
      renewPath: "/upgrade?plan=premium&interval=YEAR",
      usage: null,
    });
    expect(okExpired).toBe(true);
    const expiredCall = mockedSendEmail.mock.calls.at(-1)![0];
    expect(expiredCall.text).toContain("https://x.example/account/subscription");
    expect(expiredCall.text).not.toContain("/upgrade?plan=premium");
  });
});

describe("sendExpiryReminders", () => {
  it("queries non-banned paid users inside the [graceCutoff(now), +7d] expiry window", async () => {
    prismaMock.user.findMany.mockResolvedValue([]);

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 0, reminderEmailCount: 0 });
    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tier: { not: "free" },
          OR: [{ banned: false }, { banned: null }],
          tierExpiresAt: { gte: graceCutoff(NOW), lte: addDays(NOW, 7) },
        },
      }),
    );
  });

  it("skips banned users while still reminding users with banned=null or false", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      makeUser({ id: "u-banned", banned: true }),
      makeUser({ id: "u-null", banned: null }),
    ]);

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 1, reminderEmailCount: 1 });
    expect(prismaMock.notification.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: "u-null" }),
    });
    expect(mockedSendEmail).toHaveBeenCalledTimes(1);
  });

  it("sends T3 notification + email for first-time reminder", async () => {
    const exp = addDays(NOW, 2);
    prismaMock.user.findMany.mockResolvedValue([
      makeUser({
        id: "u1",
        tierExpiresAt: exp,
        expiryReminderFor: null,
        expiryReminderStage: null,
      }),
    ]);
    prismaMock.order.findMany.mockResolvedValue([{ userId: "u1", interval: "YEAR" }]);

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 1, reminderEmailCount: 1 });
    expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: "u1",
        tierExpiresAt: exp,
        expiryReminderFor: null,
        expiryReminderStage: null,
      },
      data: {
        expiryReminderFor: exp,
        expiryReminderStage: "T3",
      },
    });
    expect(prismaMock.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: "TRANSACTIONAL",
        audience: "USER",
        userId: "u1",
        ctaUrl: "/upgrade?plan=premium&interval=YEAR",
      }),
    });
    expect(mockedSendEmail).toHaveBeenCalledTimes(1);
  });

  it("does not duplicate when stage T3 was already sent for same expiry", async () => {
    const exp = addDays(NOW, 2);
    prismaMock.user.findMany.mockResolvedValue([
      makeUser({ tierExpiresAt: exp, expiryReminderFor: exp, expiryReminderStage: "T3" }),
    ]);

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 0, reminderEmailCount: 0 });
    expect(prismaMock.notification.create).not.toHaveBeenCalled();
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("treats legacy expiryReminderFor match with stage=null as T7 already sent", async () => {
    const exp = addDays(NOW, 5);
    prismaMock.user.findMany.mockResolvedValue([
      makeUser({ tierExpiresAt: exp, expiryReminderFor: exp, expiryReminderStage: null }),
    ]);

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 0, reminderEmailCount: 0 });
    expect(prismaMock.notification.create).not.toHaveBeenCalled();
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("starts a fresh reminder cycle after renewal changes tierExpiresAt", async () => {
    const newExp = addDays(NOW, 6);
    const oldExp = addDays(NOW, -20);
    prismaMock.user.findMany.mockResolvedValue([
      makeUser({
        tierExpiresAt: newExp,
        expiryReminderFor: oldExp,
        expiryReminderStage: "GRACE_LAST",
      }),
    ]);

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 1, reminderEmailCount: 1 });
    expect(prismaMock.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { expiryReminderFor: newExp, expiryReminderStage: "T7" },
      }),
    );
  });

  it("skips a row whose expiry is beyond 7 days (e.g. renewed mid-flight)", async () => {
    prismaMock.user.findMany.mockResolvedValue([makeUser({ tierExpiresAt: addDays(NOW, 40) })]);

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 0, reminderEmailCount: 0 });
    expect(prismaMock.notification.create).not.toHaveBeenCalled();
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("sends GRACE_START copy when expired 2 days ago", async () => {
    prismaMock.user.findMany.mockResolvedValue([makeUser({ tierExpiresAt: addDays(NOW, -2) })]);

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 1, reminderEmailCount: 1 });
    expect(prismaMock.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        title: expect.stringContaining("đã hết hạn"),
      }),
    });
  });

  it("creates in-app notification but skips email for demo users", async () => {
    prismaMock.user.findMany.mockResolvedValue([makeUser({ isDemo: true })]);

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 1, reminderEmailCount: 0 });
    expect(prismaMock.notification.create).toHaveBeenCalledTimes(1);
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("creates in-app notification but skips email for unverified email users", async () => {
    prismaMock.user.findMany.mockResolvedValue([makeUser({ emailVerified: false })]);

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 1, reminderEmailCount: 0 });
    expect(prismaMock.notification.create).toHaveBeenCalledTimes(1);
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("keeps notification and resolves {1, 0} when sendEmail rejects, masking email in error message", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockedSendEmail.mockRejectedValueOnce(new Error("Resend rejected recipient secret@x.com"));
    prismaMock.user.findMany.mockResolvedValue([makeUser({ id: "u-err", email: "secret@x.com" })]);

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 1, reminderEmailCount: 0 });
    expect(prismaMock.notification.create).toHaveBeenCalledTimes(1);
    const logged = errSpy.mock.calls.flat().map(String).join(" ");
    expect(logged).toContain("u-err");
    expect(logged).toContain("s***@x.com");
    expect(logged).not.toContain("secret@x.com");
    errSpy.mockRestore();
  });

  it("skips notification and email when compare-and-set returns count 0 (concurrent cron)", async () => {
    prismaMock.user.findMany.mockResolvedValue([makeUser()]);
    prismaMock.user.updateMany.mockResolvedValue({ count: 0 });

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 0, reminderEmailCount: 0 });
    expect(prismaMock.notification.create).not.toHaveBeenCalled();
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("reports per-user transaction error to error.log (redacted) and continues processing user 2", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-sub-rem-err-"));
    process.env.LOG_DIR = tmpDir;
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      prismaMock.user.findMany.mockResolvedValue([makeUser({ id: "u1" }), makeUser({ id: "u2" })]);
      let call = 0;
      prismaMock.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
        call++;
        if (call === 1) throw new Error("tx fail for secret@x.com");
        return fn(prismaMock);
      });

      const res = await sendExpiryReminders(NOW);

      expect(res).toEqual({ reminderCount: 1, reminderEmailCount: 1 });
      expect(prismaMock.notification.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ userId: "u2" }),
      });

      const logFile = path.join(tmpDir, "error.log");
      expect(fs.existsSync(logFile)).toBe(true);
      const last = JSON.parse(fs.readFileSync(logFile, "utf8").trim().split("\n").at(-1)!);
      expect(last.source).toBe("cron");
      expect(last.userId).toBe("u1");
      expect(last.msg).toContain("s***@x.com");
      expect(last.msg).not.toContain("secret@x.com");
    } finally {
      delete process.env.LOG_DIR;
      fs.rmSync(tmpDir, { recursive: true, force: true });
      errSpy.mockRestore();
    }
  });

  it("includes user with tierExpiresAt === graceCutoff(now) (GRACE_LAST day) via gte window", async () => {
    const cutoff = graceCutoff(NOW);
    prismaMock.user.findMany.mockResolvedValue([makeUser({ id: "u-last", tierExpiresAt: cutoff })]);

    const res = await sendExpiryReminders(NOW);

    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tierExpiresAt: { gte: cutoff, lte: addDays(NOW, 7) },
        }),
      }),
    );
    expect(res).toEqual({ reminderCount: 1, reminderEmailCount: 1 });
    expect(prismaMock.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { expiryReminderFor: cutoff, expiryReminderStage: "GRACE_LAST" },
      }),
    );
  });

  it("skips GRACE_START and GRACE_LAST reminders for demo users, while keeping T3 in-app", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      makeUser({ id: "demo-grace-start", isDemo: true, tierExpiresAt: addDays(NOW, -2) }),
      makeUser({ id: "demo-grace-last", isDemo: true, tierExpiresAt: graceCutoff(NOW) }),
      makeUser({ id: "demo-t3", isDemo: true, tierExpiresAt: addDays(NOW, 2) }),
    ]);

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 1, reminderEmailCount: 0 });
    expect(prismaMock.notification.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: "demo-t3" }),
    });
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("skips admin and billing-off brand recipients (no notification, no email)", async () => {
    vi.mocked(getBrand).mockImplementation((id) =>
      id === "whitelabel-nobill"
        ? { ...nhaNho, flags: { ...nhaNho.flags, billing: false } }
        : nhaNho,
    );
    prismaMock.user.findMany.mockResolvedValue([
      makeUser({ id: "u-admin", role: "admin" }),
      makeUser({ id: "u-nobill", brandId: "whitelabel-nobill" }),
      makeUser({ id: "u-teacher", role: "teacher" }),
    ]);

    const res = await sendExpiryReminders(NOW);

    expect(res).toEqual({ reminderCount: 1, reminderEmailCount: 1 });
    expect(prismaMock.notification.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: "u-teacher" }),
    });
    expect(mockedSendEmail).toHaveBeenCalledTimes(1);
  });

  it("reports error and falls back to empty context map when loadExpiryContext queries fail", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-ctx-err-"));
    process.env.LOG_DIR = tmpDir;
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      prismaMock.order.findMany.mockRejectedValueOnce(new Error("orders down"));
      prismaMock.user.findMany.mockResolvedValue([makeUser({ id: "u1", tier: "premium" })]);

      const res = await sendExpiryReminders(NOW);

      expect(res).toEqual({ reminderCount: 1, reminderEmailCount: 1 });
      expect(prismaMock.notification.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: "u1",
          ctaUrl: "/upgrade?plan=premium&interval=MONTH",
        }),
      });
      const logFile = path.join(tmpDir, "error.log");
      expect(fs.existsSync(logFile)).toBe(true);
      const last = JSON.parse(fs.readFileSync(logFile, "utf8").trim().split("\n").at(-1)!);
      expect(last.source).toBe("cron");
      expect(last.route).toBe("GET /api/cron/subscriptions");
    } finally {
      delete process.env.LOG_DIR;
      fs.rmSync(tmpDir, { recursive: true, force: true });
      errSpy.mockRestore();
    }
  });
});
