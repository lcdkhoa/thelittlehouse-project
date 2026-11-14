import { describe, expect, it } from "vitest";
import { evaluateCron, type CronRunLite } from "./evaluate";
import { CRON_JOBS } from "./registry";

describe("evaluateCron", () => {
  // Giả sử now cố định là 2026-11-13T03:00:00.000Z
  const fixedNow = new Date("2026-11-13T03:00:00.000Z");

  const asrJob = CRON_JOBS.find((j) => j.name === "asr-sweep")!;
  const subJob = CRON_JOBS.find((j) => j.name === "subscriptions")!;

  it("trả về 'never' khi chưa từng có lượt chạy nào (last is null)", () => {
    const result = evaluateCron(asrJob, null, fixedNow);
    expect(result.state).toBe("never");
  });

  it("asr-sweep (mỗi 10p, ân hạn 15p => ngưỡng 25p): chạy 24 phút trước => ok; 26 phút trước => overdue", () => {
    // 24 phút trước (fixedNow - 24 phút)
    const run24m: CronRunLite = {
      startedAt: new Date(fixedNow.getTime() - 24 * 60 * 1000),
      finishedAt: new Date(fixedNow.getTime() - 23 * 60 * 1000),
      ok: true,
    };
    expect(evaluateCron(asrJob, run24m, fixedNow).state).toBe("ok");

    // 26 phút trước (fixedNow - 26 phút)
    const run26m: CronRunLite = {
      startedAt: new Date(fixedNow.getTime() - 26 * 60 * 1000),
      finishedAt: new Date(fixedNow.getTime() - 25 * 60 * 1000),
      ok: true,
    };
    expect(evaluateCron(asrJob, run26m, fixedNow).state).toBe("overdue");
  });

  it("subscriptions (hằng ngày 02:00, ân hạn 60p => ngưỡng 25h): chạy 24h50' trước => ok, 25h01' trước => overdue", () => {
    // 24h50' trước = 1490 phút
    const run24h50: CronRunLite = {
      startedAt: new Date(fixedNow.getTime() - (24 * 60 + 50) * 60 * 1000),
      finishedAt: new Date(fixedNow.getTime() - (24 * 60 + 49) * 60 * 1000),
      ok: true,
    };
    expect(evaluateCron(subJob, run24h50, fixedNow).state).toBe("ok");

    // 25h01' trước = 1501 phút
    const run25h01: CronRunLite = {
      startedAt: new Date(fixedNow.getTime() - (25 * 60 + 1) * 60 * 1000),
      finishedAt: new Date(fixedNow.getTime() - 25 * 60 * 60 * 1000),
      ok: true,
    };
    expect(evaluateCron(subJob, run25h01, fixedNow).state).toBe("overdue");
  });

  it("lượt chạy gần nhất ok: false => state: 'failed'", () => {
    const runFailed: CronRunLite = {
      startedAt: new Date(fixedNow.getTime() - 5 * 60 * 1000),
      finishedAt: new Date(fixedNow.getTime() - 4 * 60 * 1000),
      ok: false,
      error: "Boom",
    };
    expect(evaluateCron(asrJob, runFailed, fixedNow).state).toBe("failed");
  });

  it("lượt chạy chưa xong (finishedAt: null) quá 30 phút => state: 'hung'", () => {
    const runHung: CronRunLite = {
      startedAt: new Date(fixedNow.getTime() - 31 * 60 * 1000),
      finishedAt: null,
      ok: null,
    };
    expect(evaluateCron(asrJob, runHung, fixedNow).state).toBe("hung");
  });

  it("lượt chạy chưa xong nhưng mới bắt đầu (< 30 phút) => state: 'ok'", () => {
    const runRunning: CronRunLite = {
      startedAt: new Date(fixedNow.getTime() - 5 * 60 * 1000),
      finishedAt: null,
      ok: null,
    };
    expect(evaluateCron(asrJob, runRunning, fixedNow).state).toBe("ok");
  });

  it("thứ tự ưu tiên: hung > failed > overdue > ok", () => {
    // Vừa finishedAt null > 30p vừa > cycle + grace
    const hungAndOverdue: CronRunLite = {
      startedAt: new Date(fixedNow.getTime() - 35 * 60 * 1000),
      finishedAt: null,
      ok: null,
    };
    expect(evaluateCron(asrJob, hungAndOverdue, fixedNow).state).toBe("hung");

    // Vừa failed vừa overdue
    const failedAndOverdue: CronRunLite = {
      startedAt: new Date(fixedNow.getTime() - 35 * 60 * 1000),
      finishedAt: new Date(fixedNow.getTime() - 34 * 60 * 1000),
      ok: false,
    };
    expect(evaluateCron(asrJob, failedAndOverdue, fixedNow).state).toBe("failed");
  });

  describe("tính nextRunAt", () => {
    it("daily 02:00 khi now = 03:00 UTC => 02:00 UTC ngày hôm sau", () => {
      const result = evaluateCron(subJob, null, fixedNow);
      expect(result.nextRunAt.toISOString()).toBe("2026-11-14T02:00:00.000Z");
    });

    it("daily 02:00 khi now = 01:30 UTC => 02:00 UTC cùng ngày", () => {
      const nowBefore = new Date("2026-11-13T01:30:00.000Z");
      const result = evaluateCron(subJob, null, nowBefore);
      expect(result.nextRunAt.toISOString()).toBe("2026-11-13T02:00:00.000Z");
    });

    it("everyMinutes 10 khi now = 03:04 UTC => 03:10 UTC cùng ngày", () => {
      const now = new Date("2026-11-13T03:04:15.000Z");
      const result = evaluateCron(asrJob, null, now);
      expect(result.nextRunAt.toISOString()).toBe("2026-11-13T03:10:00.000Z");
    });

    it("everyMinutes 10 khi now = 03:10:00.000Z => 03:20 UTC cùng ngày", () => {
      const now = new Date("2026-11-13T03:10:00.000Z");
      const result = evaluateCron(asrJob, null, now);
      expect(result.nextRunAt.toISOString()).toBe("2026-11-13T03:20:00.000Z");
    });

    it("everyMinutes 15 khi now = 03:55 UTC => 04:00 UTC", () => {
      const healthJob = CRON_JOBS.find((j) => j.name === "health-check")!;
      const now = new Date("2026-11-13T03:55:00.000Z");
      const result = evaluateCron(healthJob, null, now);
      expect(result.nextRunAt.toISOString()).toBe("2026-11-13T04:00:00.000Z");
    });
  });
});
