import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const mockReportError = vi.fn();
const mockLogEvent = vi.fn();
vi.mock("@/lib/observability", () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
  logEvent: (...args: unknown[]) => mockLogEvent(...args),
}));

import { withCronRun } from "./with-cron-run";

describe("withCronRun", () => {
  beforeEach(() => {
    resetPrismaMock();
    vi.clearAllMocks();
  });

  it("thành công: tạo CronRun, chạy handler, cập nhật finishedAt, ok: true, httpStatus: 200 và summary từ data", async () => {
    prismaMock.cronRun.create.mockResolvedValue({ id: "run-1", name: "asr-sweep" });
    prismaMock.cronRun.update.mockResolvedValue({ id: "run-1" });

    const response = await withCronRun("asr-sweep", async () => {
      return new Response(JSON.stringify({ success: true, data: { restarted: 2 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toEqual({ restarted: 2 });

    // Đã tạo CronRun lúc bắt đầu
    expect(prismaMock.cronRun.create).toHaveBeenCalledWith({
      data: {
        name: "asr-sweep",
        startedAt: expect.any(Date),
      },
      select: { id: true },
    });

    // Đã cập nhật CronRun lúc kết thúc
    expect(prismaMock.cronRun.update).toHaveBeenCalledWith({
      where: { id: "run-1" },
      data: expect.objectContaining({
        ok: true,
        httpStatus: 200,
        summary: { restarted: 2 },
        finishedAt: expect.any(Date),
        durationMs: expect.any(Number),
      }),
    });

    // logEvent info cron done
    expect(mockLogEvent).toHaveBeenCalledWith(
      "info",
      "cron",
      "asr-sweep done",
      expect.objectContaining({
        ok: true,
        httpStatus: 200,
      }),
    );
    // Không reportError khi thành công
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it("handler trả 500: CronRun.ok = false, httpStatus 500, error từ body, KHÔNG reportError cho lượt hỏng (handler đã ghi)", async () => {
    prismaMock.cronRun.create.mockResolvedValue({ id: "run-2", name: "unverified-accounts" });
    prismaMock.cronRun.update.mockResolvedValue({ id: "run-2" });

    const response = await withCronRun("unverified-accounts", async () => {
      return new Response(JSON.stringify({ success: false, error: "Internal server error" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      });
    });

    expect(response.status).toBe(500);

    expect(prismaMock.cronRun.update).toHaveBeenCalledWith({
      where: { id: "run-2" },
      data: expect.objectContaining({
        ok: false,
        httpStatus: 500,
        error: "Internal server error",
      }),
    });

    // KHÔNG reportError cho lượt hỏng
    expect(mockReportError).not.toHaveBeenCalled();

    // logEvent vẫn ghi
    expect(mockLogEvent).toHaveBeenCalledWith(
      "info",
      "cron",
      "unverified-accounts done",
      expect.objectContaining({
        ok: false,
        httpStatus: 500,
      }),
    );
  });

  it("prisma.cronRun.create ném: reportError và vẫn chạy handler bình thường", async () => {
    prismaMock.cronRun.create.mockRejectedValue(new Error("DB connection timeout"));

    const response = await withCronRun("notifications-cleanup", async () => {
      return new Response(JSON.stringify({ success: true, data: { deleted: 5 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.deleted).toBe(5);

    // reportError được gọi cho lỗi ghi CronRun
    expect(mockReportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ source: "cron", route: "notifications-cleanup" }),
    );
    // Không gọi update vì runId null
    expect(prismaMock.cronRun.update).not.toHaveBeenCalled();
  });

  it("prisma.cronRun.update ném: reportError và vẫn trả về response của handler", async () => {
    prismaMock.cronRun.create.mockResolvedValue({ id: "run-3", name: "subscriptions" });
    prismaMock.cronRun.update.mockRejectedValue(new Error("DB disk full"));

    const response = await withCronRun("subscriptions", async () => {
      return new Response(JSON.stringify({ success: true, expiredCount: 3 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    expect(response.status).toBe(200);
    expect(mockReportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ source: "cron", route: "subscriptions" }),
    );
  });

  it("cắt error của body nếu dài quá 1 KB (1024 ký tự)", async () => {
    prismaMock.cronRun.create.mockResolvedValue({ id: "run-4", name: "media-purge" });
    prismaMock.cronRun.update.mockResolvedValue({ id: "run-4" });

    const longError = "A".repeat(2000);
    await withCronRun("media-purge", async () => {
      return new Response(JSON.stringify({ success: false, error: longError }), {
        status: 500,
        headers: { "content-type": "application/json" },
      });
    });

    expect(prismaMock.cronRun.update).toHaveBeenCalledWith({
      where: { id: "run-4" },
      data: expect.objectContaining({
        ok: false,
        httpStatus: 500,
        error: "A".repeat(1024),
      }),
    });
  });
});
