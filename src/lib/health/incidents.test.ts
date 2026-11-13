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
    expect(formatIncidentKey("db")).toBe("Cơ sở dữ liệu không trả lời");
    expect(formatIncidentKey("logdir")).toBe("Thư mục log không ghi được");
    expect(formatIncidentKey("cron:asr-sweep:failed")).toBe("Cron asr-sweep hỏng");
    expect(formatIncidentKey("cron:subscriptions:overdue")).toBe("Cron subscriptions quá giờ");
    expect(formatIncidentKey("cron:media-purge:hung")).toBe("Cron media-purge treo");
  });

  it("returns fallback for unknown or generic key", () => {
    expect(formatIncidentKey("unknown-incident")).toBe("unknown-incident");
  });
});
