import { describe, expect, it } from "vitest";
import { createTranslator } from "@/i18n";
import {
  formatBytes,
  formatCronSchedule,
  formatDuration,
  formatNextRun,
  formatUptime,
  maskStackLines,
} from "./health-helpers";

const tVi = createTranslator("vi");
const tEn = createTranslator("en");

describe("health-helpers", () => {
  describe("formatUptime", () => {
    it("formats days and hours in vi and en", () => {
      const sec = 3 * 86400 + 4 * 3600 + 120;
      expect(formatUptime(sec, tVi)).toBe("chạy liên tục 3 ngày 4 giờ");
      expect(formatUptime(sec, tEn)).toBe("running for 3d 4h");
    });

    it("formats hours and minutes when under 1 day", () => {
      const sec = 2 * 3600 + 15 * 60;
      expect(formatUptime(sec, tVi)).toBe("chạy liên tục 2 giờ 15 phút");
      expect(formatUptime(sec, tEn)).toBe("running for 2h 15m");
    });

    it("formats minutes when under 1 hour", () => {
      const sec = 42 * 60;
      expect(formatUptime(sec, tVi)).toBe("chạy liên tục 42 phút");
      expect(formatUptime(sec, tEn)).toBe("running for 42m");
    });
  });

  describe("formatBytes", () => {
    it("formats null or undefined as dash", () => {
      expect(formatBytes(null)).toBe("—");
      expect(formatBytes(undefined)).toBe("—");
    });

    it("formats MB and GB", () => {
      expect(formatBytes(61 * 1024 * 1024)).toBe("61 MB");
      expect(formatBytes(50 * 1024 * 1024 * 1024)).toBe("50.0 GB");
    });
  });

  describe("formatDuration", () => {
    it("formats milliseconds into seconds", () => {
      expect(formatDuration(null)).toBe("—");
      expect(formatDuration(1200)).toBe("1.2 s");
      expect(formatDuration(350)).toBe("0.4 s");
      expect(formatDuration(1200, "vi")).toBe("1,2 s");
      expect(formatDuration(1200, "en")).toBe("1.2 s");
    });
  });

  describe("formatCronSchedule", () => {
    it("formats everyMinutes", () => {
      expect(formatCronSchedule({ everyMinutes: 10 }, tVi)).toBe("mỗi 10 phút");
      expect(formatCronSchedule({ everyMinutes: 10 }, tEn)).toBe("every 10m");
    });

    it("formats dailyAtUtc into VN time (UTC+7)", () => {
      // 02:00 UTC = 09:00 VN
      expect(formatCronSchedule({ dailyAtUtc: { hour: 2, minute: 0 } }, tVi)).toBe(
        "09:00 hằng ngày",
      );
      expect(formatCronSchedule({ dailyAtUtc: { hour: 2, minute: 0 } }, tEn)).toBe("09:00 daily");
      // 05:00 UTC = 12:00 VN
      expect(formatCronSchedule({ dailyAtUtc: { hour: 5, minute: 0 } }, tVi)).toBe(
        "12:00 hằng ngày",
      );
      expect(formatCronSchedule({ dailyAtUtc: { hour: 5, minute: 0 } }, tEn)).toBe("12:00 daily");
    });
  });

  describe("formatNextRun", () => {
    it("formats next run time today or tomorrow", () => {
      const now = new Date("2026-11-13T09:00:00.000Z"); // 16:00 VN
      // Next run at 16:15 VN (09:15 UTC)
      const nextRunToday = new Date("2026-11-13T09:15:00.000Z");
      expect(formatNextRun(nextRunToday.toISOString(), tVi, now)).toBe("16:15");

      // Missed run in the past
      const missedRun = new Date("2026-11-13T08:50:00.000Z");
      expect(formatNextRun(missedRun.toISOString(), tVi, now)).toBe("đã lỡ 15:50");

      // Tomorrow
      const tomorrowRun = new Date("2026-11-14T02:00:00.000Z");
      expect(formatNextRun(tomorrowRun.toISOString(), tVi, now)).toBe("mai 09:00");
      expect(formatNextRun(tomorrowRun.toISOString(), tEn, now)).toBe("tomorrow 09:00");
    });
  });

  describe("maskStackLines", () => {
    it("separates node_modules lines and counts them", () => {
      const stack = `TypeError: Cannot read properties of undefined
    at buildOutline (src/lib/course-outline.ts:88:31)
    at GET (src/app/api/courses/[id]/outline/route.ts:41:22)
    at async AppRouteRouteModule.execute (node_modules/next/dist/server/future/route-modules/app-route/module.js:254:26)
    at async doRender (node_modules/next/dist/server/base-server.js:1438:30)`;

      const { displayedLines, hiddenCount, totalLines } = maskStackLines(stack);
      expect(hiddenCount).toBe(2);
      expect(totalLines).toBe(5);
      expect(displayedLines.some((l) => l.includes("node_modules"))).toBe(false);
      expect(displayedLines.some((l) => l.includes("buildOutline"))).toBe(true);
    });
  });
});
