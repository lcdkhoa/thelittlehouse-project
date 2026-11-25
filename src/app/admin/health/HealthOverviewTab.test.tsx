import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import HealthOverviewTab from "./HealthOverviewTab";
import type { HealthSummary } from "@/lib/health";

const sampleSummary: HealthSummary = {
  checkedAt: "2026-11-13T09:42:00.000Z",
  version: "prod-v1.11.0-2026",
  db: { ok: true, ms: 42 },
  logDir: { ok: true, usedBytes: 61 * 1024 * 1024, freeBytes: 50 * 1024 * 1024 * 1024 },
  crons: [
    {
      name: "asr-sweep",
      state: "ok",
      lastStartedAt: "2026-11-13T09:40:00.000Z",
      nextRunAt: "2026-11-13T09:50:00.000Z",
    },
    {
      name: "health-check",
      state: "ok",
      lastStartedAt: "2026-11-13T09:30:00.000Z",
      nextRunAt: "2026-11-13T09:45:00.000Z",
    },
  ],
  openIncidents: [],
  errors24h: { needsAttention: 2, regressed: 0, occurrences: 37, warnings: 1 },
  alertEmailsConfigured: true,
  bulletinSent: 0,
  purged: { cronRuns: 0, loginEvents: 0 },
};

describe("HealthOverviewTab", () => {
  it("renders empty state when summary is null", () => {
    renderWithProviders(<HealthOverviewTab summary={null} version="dev" uptimeSec={100} />, {
      locale: "vi",
    });
    expect(screen.getByText("Chưa có lượt kiểm — kiểm tra crontab trên máy")).toBeInTheDocument();
  });

  it("renders green band when openIncidents is empty", () => {
    renderWithProviders(
      <HealthOverviewTab summary={sampleSummary} version="prod-v1.11.0-2026" uptimeSec={3600} />,
      { locale: "vi" },
    );
    expect(screen.getByText("Mọi thứ đang chạy bình thường")).toBeInTheDocument();
    expect(screen.getByText("42 ms")).toBeInTheDocument();
    expect(screen.getByText("61 MB")).toBeInTheDocument();
    expect(screen.getByText("ghi được · còn trống 50.0 GB")).toBeInTheDocument();
  });

  it("renders red band and incident count when openIncidents has items", () => {
    const summaryWithIncident: HealthSummary = {
      ...sampleSummary,
      openIncidents: ["cron:media-purge:failed", "cron:unverified-accounts:overdue"],
      crons: [
        {
          name: "media-purge",
          state: "failed",
          lastStartedAt: "2026-11-12T12:00:00.000Z",
          nextRunAt: "2026-11-13T12:00:00.000Z",
        },
      ],
    };

    renderWithProviders(
      <HealthOverviewTab
        summary={summaryWithIncident}
        version="prod-v1.11.0-2026"
        uptimeSec={3600}
      />,
      { locale: "vi" },
    );

    expect(screen.getByText(/2 vấn đề cần xem/i)).toBeInTheDocument();
    expect(screen.getByText("Hỏng")).toBeInTheDocument();
  });

  it("shows note when alertEmailsConfigured is false", () => {
    const summaryNoEmail: HealthSummary = {
      ...sampleSummary,
      alertEmailsConfigured: false,
    };

    renderWithProviders(
      <HealthOverviewTab summary={summaryNoEmail} version="dev" uptimeSec={100} />,
      { locale: "vi" },
    );

    expect(screen.getByText("Chưa cấu hình email cảnh báo (ALERT_EMAILS)")).toBeInTheDocument();
  });

  it("shows not writable when logDir.ok is false", () => {
    const summaryLogFailed: HealthSummary = {
      ...sampleSummary,
      logDir: { ok: false, usedBytes: 1024, freeBytes: 0 },
    };

    renderWithProviders(
      <HealthOverviewTab summary={summaryLogFailed} version="dev" uptimeSec={100} />,
      { locale: "vi" },
    );

    expect(screen.getByText("1 KB")).toBeInTheDocument();
    expect(screen.getByText("không ghi được")).toBeInTheDocument();
  });

  it("translates incident keys on the status band", () => {
    const summaryWithIncidents: HealthSummary = {
      ...sampleSummary,
      openIncidents: ["cron:media-purge:failed", "db"],
    };

    renderWithProviders(
      <HealthOverviewTab summary={summaryWithIncidents} version="dev" uptimeSec={100} />,
      { locale: "vi" },
    );

    expect(screen.getByText(/Cron media-purge hỏng/)).toBeInTheDocument();
    expect(screen.getByText(/Không kết nối được cơ sở dữ liệu/)).toBeInTheDocument();
    expect(screen.queryByText(/cron:media-purge:failed/)).not.toBeInTheDocument();
  });

  it("shows warning chip with failure count when a cron succeeded with failed items", () => {
    const summaryWithFailures: HealthSummary = {
      ...sampleSummary,
      crons: [
        {
          name: "media-purge",
          state: "ok",
          lastStartedAt: "2026-11-13T09:40:00.000Z",
          nextRunAt: "2026-11-13T09:50:00.000Z",
          durationMs: 2100,
          failed: 3,
        },
      ],
    };

    renderWithProviders(
      <HealthOverviewTab summary={summaryWithFailures} version="dev" uptimeSec={100} />,
      { locale: "vi" },
    );

    expect(screen.getByText("Thành công · 3 mục lỗi")).toBeInTheDocument();
    expect(screen.getByText("2,1 s")).toBeInTheDocument();
  });

  it("renders never empty state by default when summary is null", () => {
    renderWithProviders(
      <HealthOverviewTab summary={null} version="dev" uptimeSec={100} emptyReason="never" />,
      { locale: "vi" },
    );

    expect(screen.getByText(/Chưa có lượt kiểm — kiểm tra crontab trên máy/)).toBeInTheDocument();
  });

  it("renders failing empty state when emptyReason is failing", () => {
    renderWithProviders(
      <HealthOverviewTab
        summary={null}
        version="dev"
        uptimeSec={100}
        emptyReason="failing"
        lastFailedAt="2026-11-14T00:30:00.000Z"
      />,
      { locale: "vi" },
    );

    expect(screen.getByText(/health-check đang lỗi/i)).toBeInTheDocument();
    expect(screen.getByText(/07:30/)).toBeInTheDocument();
  });
});
