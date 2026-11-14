import { afterEach, describe, expect, it, vi } from "vitest";
import type { ErrorGroup } from "@/lib/observability/log-reader";
import { getAlertRecipients, selectBulletin } from "./bulletin";

describe("getAlertRecipients", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("parses comma-separated emails, trims whitespace and filters out empty values", () => {
    vi.stubEnv("ALERT_EMAILS", " admin@example.com , dev@example.com, , alert@company.vn ");
    expect(getAlertRecipients()).toEqual([
      "admin@example.com",
      "dev@example.com",
      "alert@company.vn",
    ]);
  });

  it("returns empty array if ALERT_EMAILS is not set or empty", () => {
    delete process.env.ALERT_EMAILS;
    expect(getAlertRecipients()).toEqual([]);

    vi.stubEnv("ALERT_EMAILS", "   ");
    expect(getAlertRecipients()).toEqual([]);
  });
});

describe("selectBulletin", () => {
  function makeGroup(overrides: Partial<ErrorGroup>): ErrorGroup {
    return {
      fp: "fp_" + Math.random().toString(36).slice(2, 8),
      source: "api",
      level: "error",
      msg: "Internal server error",
      status: 500,
      count: 1,
      firstSeen: "2026-11-13T08:00:00.000Z",
      lastSeen: "2026-11-13T09:00:00.000Z",
      firstSeenTruncated: false,
      latest: {
        ts: "2026-11-13T09:00:00.000Z",
        level: "error",
        source: "api",
        msg: "Internal server error",
        version: "dev",
        status: 500,
      },
      hourly: new Array(24).fill(0),
      ...overrides,
    };
  }

  it("filters out IGNORED issues", () => {
    const group = makeGroup({ fp: "fp_ignored" });
    const issues = new Map([
      ["fp_ignored", { status: "IGNORED" as const, resolvedAt: null, lastNotifiedAt: null }],
    ]);
    const res = selectBulletin([group], issues);
    expect(res).toHaveLength(0);
  });

  it("includes new error that has no issue record", () => {
    const group = makeGroup({ fp: "fp_new" });
    const issues = new Map();
    const res = selectBulletin([group], issues);
    expect(res).toHaveLength(1);
    expect(res[0]?.fp).toBe("fp_new");
  });

  it("includes new error that has OPEN issue and lastNotifiedAt is null", () => {
    const group = makeGroup({ fp: "fp_open" });
    const issues = new Map([
      ["fp_open", { status: "OPEN" as const, resolvedAt: null, lastNotifiedAt: null }],
    ]);
    const res = selectBulletin([group], issues);
    expect(res).toHaveLength(1);
    expect(res[0]?.fp).toBe("fp_open");
  });

  it("excludes new error that was already notified", () => {
    const group = makeGroup({ fp: "fp_notified" });
    const issues = new Map([
      [
        "fp_notified",
        {
          status: "OPEN" as const,
          resolvedAt: null,
          lastNotifiedAt: new Date("2026-11-13T08:30:00.000Z"),
        },
      ],
    ]);
    const res = selectBulletin([group], issues);
    expect(res).toHaveLength(0);
  });

  it("includes regressed error when lastNotifiedAt < resolvedAt", () => {
    const group = makeGroup({
      fp: "fp_regressed",
      lastSeen: "2026-11-13T09:00:00.000Z",
    });
    const issues = new Map([
      [
        "fp_regressed",
        {
          status: "RESOLVED" as const,
          resolvedAt: new Date("2026-11-13T08:00:00.000Z"),
          lastNotifiedAt: new Date("2026-11-13T07:00:00.000Z"), // notified before fix
        },
      ],
    ]);
    const res = selectBulletin([group], issues);
    expect(res).toHaveLength(1);
    expect(res[0]?.fp).toBe("fp_regressed");
  });

  it("excludes regressed error when lastNotifiedAt >= resolvedAt", () => {
    const group = makeGroup({
      fp: "fp_regressed_already_notified",
      lastSeen: "2026-11-13T09:00:00.000Z",
    });
    const issues = new Map([
      [
        "fp_regressed_already_notified",
        {
          status: "RESOLVED" as const,
          resolvedAt: new Date("2026-11-13T08:00:00.000Z"),
          lastNotifiedAt: new Date("2026-11-13T08:15:00.000Z"), // notified after fix
        },
      ],
    ]);
    const res = selectBulletin([group], issues);
    expect(res).toHaveLength(0);
  });

  it("excludes non-500 status and non-api/render sources and warnings", () => {
    const g400 = makeGroup({ fp: "fp_400", status: 400 });
    const gEmail = makeGroup({ fp: "fp_email", source: "email" });
    const gCron = makeGroup({ fp: "fp_cron", source: "cron" });
    const gWarn = makeGroup({ fp: "fp_warn", level: "warn" });

    const res = selectBulletin([g400, gEmail, gCron, gWarn], new Map());
    expect(res).toHaveLength(0);
  });

  it("caps result at 10 items when given 15 valid groups", () => {
    const groups = Array.from({ length: 15 }, (_, i) => makeGroup({ fp: `fp_${i}` }));
    const res = selectBulletin(groups, new Map());
    expect(res).toHaveLength(10);
  });
});
