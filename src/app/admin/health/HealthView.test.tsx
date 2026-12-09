import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { renderWithProviders } from "../../../../test/render";
import HealthView from "./HealthView";
import type { HealthSummary } from "@/lib/health";

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(),
  usePathname: vi.fn(),
  useSearchParams: vi.fn(),
}));

const mockFetch = vi.fn();
global.fetch = mockFetch;

const sampleSummary: HealthSummary = {
  checkedAt: "2026-11-13T09:42:00.000Z",
  version: "prod-v1.11.0-2026",
  db: { ok: true, ms: 42 },
  logDir: { ok: true, usedBytes: 61 * 1024 * 1024, freeBytes: 50 * 1024 * 1024 * 1024 },
  crons: [],
  openIncidents: [],
  errors24h: { needsAttention: 3, regressed: 1, occurrences: 45, warnings: 2 },
  alertEmailsConfigured: true,
  bulletinSent: 0,
  purged: { cronRuns: 0, loginEvents: 0 },
};

describe("HealthView", () => {
  const mockReplace = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRouter).mockReturnValue({ replace: mockReplace } as never);
    vi.mocked(usePathname).mockReturnValue("/admin/health");
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams() as never);
  });

  it("renders overview tab by default and for unknown tab query", () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("tab=xyz") as never);

    renderWithProviders(
      <HealthView initialSummary={sampleSummary} version="prod-v1.11.0-2026" uptimeSec={3600} />,
      { locale: "vi" },
    );

    expect(screen.getByText("Mọi thứ đang chạy bình thường")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Tổng quan" })).toHaveAttribute("aria-selected", "true");
  });

  it("renders logs tab when ?tab=logs is present", () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("tab=logs") as never);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { items: [], nextCursor: null } }),
    });

    renderWithProviders(
      <HealthView initialSummary={sampleSummary} version="prod-v1.11.0-2026" uptimeSec={3600} />,
      { locale: "vi" },
    );

    expect(screen.getByRole("tab", { name: "Log" })).toHaveAttribute("aria-selected", "true");
  });

  it("renders errors tab when ?tab=errors is present", () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("tab=errors") as never);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [], counts: { attention: 3, resolved: 0, ignored: 0, all: 3 } },
      }),
    });

    renderWithProviders(
      <HealthView initialSummary={sampleSummary} version="prod-v1.11.0-2026" uptimeSec={3600} />,
      { locale: "vi" },
    );

    expect(screen.getByRole("tab", { name: /Lỗi/i })).toHaveAttribute("aria-selected", "true");
  });

  it("switches tab and updates URL on click", () => {
    renderWithProviders(
      <HealthView initialSummary={sampleSummary} version="prod-v1.11.0-2026" uptimeSec={3600} />,
      { locale: "vi" },
    );

    const logsTabBtn = screen.getByRole("tab", { name: "Log" });
    fireEvent.click(logsTabBtn);

    expect(mockReplace).toHaveBeenCalledWith("/admin/health?tab=logs");
  });

  it("calls live check endpoint on Check Now click", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          db: { ok: true, ms: 12 },
          logDir: { ok: true, usedBytes: 65 * 1024 * 1024, freeBytes: 50 * 1024 * 1024 * 1024 },
          version: "prod-v1.11.0-2026",
          uptimeSec: 4000,
        },
      }),
    });

    renderWithProviders(
      <HealthView initialSummary={sampleSummary} version="prod-v1.11.0-2026" uptimeSec={3600} />,
      { locale: "vi" },
    );

    const checkNowBtn = screen.getByRole("button", { name: /Kiểm lại ngay/i });
    fireEvent.click(checkNowBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("/api/admin/health/check", { method: "POST" });
    });

    await waitFor(() => {
      expect(screen.getByText("12 ms")).toBeInTheDocument();
    });
  });

  it("keeps empty state and shows live check alert when there is no snapshot (both ok)", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          db: { ok: true, ms: 5 },
          logDir: { ok: true, usedBytes: 1, freeBytes: 1 },
          uptimeSec: 10,
          alertEmailsConfigured: false,
        },
      }),
    });

    renderWithProviders(
      <HealthView initialSummary={null} version="prod-v1.11.0-2026" uptimeSec={3600} />,
      { locale: "vi" },
    );

    fireEvent.click(screen.getByRole("button", { name: /Kiểm lại ngay/i }));

    await waitFor(() => {
      expect(screen.getByText(/Kiểm trực tiếp lúc/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Mọi thứ đang chạy bình thường/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Chưa có lượt kiểm/i)).toBeInTheDocument();
  });

  it("shows error severity live check alert when there is no snapshot and db fails", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          db: { ok: false, ms: null },
          logDir: { ok: true, usedBytes: 1, freeBytes: 1 },
          uptimeSec: 10,
        },
      }),
    });

    renderWithProviders(
      <HealthView initialSummary={null} version="prod-v1.11.0-2026" uptimeSec={3600} />,
      { locale: "vi" },
    );

    fireEvent.click(screen.getByRole("button", { name: /Kiểm lại ngay/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/lỗi/i);
    expect(screen.getByText(/Kiểm trực tiếp lúc/i)).toBeInTheDocument();
    expect(screen.getByText(/Chưa có lượt kiểm/i)).toBeInTheDocument();
  });

  it("renders inside ModernAppPage (single main[data-app-page=list], h1, no breadcrumb)", () => {
    const { container } = renderWithProviders(
      <HealthView initialSummary={null} version="prod-v1.11.0-2026" uptimeSec={3600} />,
      { locale: "vi" },
    );
    expect(container.querySelectorAll('main[data-app-page="list"]')).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Sức khoẻ hệ thống");
    expect(container.querySelector('nav[aria-label="breadcrumb"]')).toBeNull();
  });
});
