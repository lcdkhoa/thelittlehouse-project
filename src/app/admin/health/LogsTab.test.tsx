import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import LogsTab from "./LogsTab";

const mockFetch = vi.fn();
global.fetch = mockFetch;

const sampleLog = {
  ts: "2026-11-13T09:12:44.051Z",
  level: "error",
  source: "api",
  msg: "GET /api/courses/[id]/outline 500 · Cannot read properties",
  version: "prod-v1.11.0-2026",
  fp: "abcd1234abcd1234",
  route: "/api/courses/[id]/outline",
  requestId: "req_7f3a9c",
  stack: `TypeError: Cannot read properties
    at buildOutline (src/lib/course-outline.ts:88:31)
    at async doRender (node_modules/next/dist/server/base-server.js:1438:30)`,
};

function logsResponse(items: unknown[], nextCursor: string | null = null) {
  return {
    ok: true,
    json: async () => ({
      success: true,
      data: { items, nextCursor },
    }),
  };
}

describe("LogsTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fetches logs on mount and renders lines", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          items: [sampleLog],
          nextCursor: null,
        },
      }),
    });

    renderWithProviders(<LogsTab />, { locale: "vi" });

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("/api/admin/health/logs");
    });

    expect(screen.getByText(/GET \/api\/courses\/\[id\]\/outline 500/i)).toBeInTheDocument();
  });

  it("expands JSON context on click and toggles library stack lines", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          items: [sampleLog],
          nextCursor: null,
        },
      }),
    });

    renderWithProviders(<LogsTab />, { locale: "vi" });

    await waitFor(() => {
      expect(screen.getByText(/GET \/api\/courses\/\[id\]\/outline 500/i)).toBeInTheDocument();
    });

    // Click the log line to expand
    fireEvent.click(screen.getByText(/GET \/api\/courses\/\[id\]\/outline 500/i));

    // Links should appear
    expect(screen.getByText(/mở lỗi đã gộp/i)).toBeInTheDocument();
    expect(screen.getByText(/lọc theo req_7f3a9c/i)).toBeInTheDocument();

    // Library lines button should be visible (1 line hidden)
    expect(screen.getByText(/Hiện 1 dòng thư viện/i)).toBeInTheDocument();

    // Toggle library lines
    fireEvent.click(screen.getByText(/Hiện 1 dòng thư viện/i));
    expect(screen.getByText(/Ẩn 1 dòng thư viện/i)).toBeInTheDocument();
  });

  it("switches level filter and fetches with level parameter", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [], nextCursor: null },
      }),
    });

    renderWithProviders(<LogsTab />, { locale: "vi" });

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [sampleLog], nextCursor: null },
      }),
    });

    const errorBtn = screen.getByRole("button", { name: "Lỗi" });
    fireEvent.click(errorBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("/api/admin/health/logs?level=error");
    });
  });

  it("filters by range via ModernFilter and displays active chip", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [], nextCursor: null },
      }),
    });

    renderWithProviders(<LogsTab />, { locale: "vi" });

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    // Open filter popover
    const filterBtn = screen.getByRole("button", { name: /Bộ lọc/i });
    fireEvent.click(filterBtn);

    // Click 1 giờ qua option
    const option = await screen.findByText("1 giờ qua");
    fireEvent.click(option);

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [sampleLog], nextCursor: null },
      }),
    });

    // Click Áp dụng
    const applyBtn = screen.getByRole("button", { name: "Áp dụng" });
    fireEvent.click(applyBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining("from="));
    });

    // Active chip with X should be present
    expect(screen.getByText("Khoảng: 1 giờ qua")).toBeInTheDocument();
  });

  it("debounces search: typing 3 characters quickly sends one request with q=abc", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockFetch.mockResolvedValue(logsResponse([]));

      renderWithProviders(<LogsTab />, { locale: "vi" });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });

      const input = screen.getByRole("searchbox");

      fireEvent.change(input, { target: { value: "a" } });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });

      fireEvent.change(input, { target: { value: "ab" } });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });

      fireEvent.change(input, { target: { value: "abc" } });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });

      expect(mockFetch.mock.calls.filter(([url]) => String(url).includes("q="))).toHaveLength(0);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });

      const qCalls = mockFetch.mock.calls.filter(([url]) => String(url).includes("q="));
      expect(qCalls).toHaveLength(1);
      expect(String(qCalls[0][0])).toContain("/api/admin/health/logs");
      expect(String(qCalls[0][0])).toContain("q=abc");
    } finally {
      vi.useRealTimers();
    }
  });
});
