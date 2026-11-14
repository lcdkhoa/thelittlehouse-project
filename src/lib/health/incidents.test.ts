import { describe, expect, it } from "vitest";
import { diffIncidents, formatIncidentKey } from "./incidents";

describe("diffIncidents", () => {
  it("computes opened and closed incident keys correctly", () => {
    const prev = ["db"];
    const current = ["cron:asr-sweep:failed"];
    const diff = diffIncidents(prev, current);

    expect(diff.opened).toEqual(["cron:asr-sweep:failed"]);
    expect(diff.closed).toEqual(["db"]);
  });

  it("returns empty arrays when incidents have not changed", () => {
    const prev = ["db", "logdir"];
    const current = ["db", "logdir"];
    const diff = diffIncidents(prev, current);

    expect(diff.opened).toEqual([]);
    expect(diff.closed).toEqual([]);
  });

  it("handles new opened incidents without closing existing ones", () => {
    const prev = ["db"];
    const current = ["db", "logdir"];
    const diff = diffIncidents(prev, current);

    expect(diff.opened).toEqual(["logdir"]);
    expect(diff.closed).toEqual([]);
  });
});

describe("formatIncidentKey", () => {
  it("translates known keys into friendly Vietnamese messages", () => {
    expect(formatIncidentKey("db")).toBe("Không kết nối được cơ sở dữ liệu");
    expect(formatIncidentKey("logdir")).toBe("Ổ log không ghi được");
    expect(formatIncidentKey("cron:asr-sweep:failed")).toBe("Cron asr-sweep hỏng");
    expect(formatIncidentKey("cron:subscriptions:overdue")).toBe("Cron subscriptions quá giờ");
    expect(formatIncidentKey("cron:media-purge:hung")).toBe("Cron media-purge treo");
  });

  it("translates with t function when provided", () => {
    const mockT = (key: string, vals?: Record<string, string | number>) => {
      if (key === "admin.health.incidents.db") return "Database error";
      if (key === "admin.health.incidents.logdir") return "Logdir error";
      if (key === "admin.health.incidents.cronFailed") return `Cron ${vals?.name} failed`;
      if (key === "admin.health.incidents.cronOverdue") return `Cron ${vals?.name} overdue`;
      if (key === "admin.health.incidents.cronHung") return `Cron ${vals?.name} hung`;
      return key;
    };
    expect(formatIncidentKey("db", mockT)).toBe("Database error");
    expect(formatIncidentKey("logdir", mockT)).toBe("Logdir error");
    expect(formatIncidentKey("cron:asr-sweep:failed", mockT)).toBe("Cron asr-sweep failed");
    expect(formatIncidentKey("cron:subscriptions:overdue", mockT)).toBe(
      "Cron subscriptions overdue",
    );
    expect(formatIncidentKey("cron:media-purge:hung", mockT)).toBe("Cron media-purge hung");
  });

  it("returns fallback for unknown or generic key", () => {
    expect(formatIncidentKey("unknown-incident")).toBe("unknown-incident");
  });
});
