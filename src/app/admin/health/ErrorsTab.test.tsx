import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import ErrorsTab from "./ErrorsTab";
import { formatLastActive } from "@/lib/device-display";

const mockFetch = vi.fn();
global.fetch = mockFetch;

function okResponse(items: unknown[]) {
  return {
    ok: true,
    json: async () => ({
      success: true,
      data: {
        items,
        counts: {
          attention: items.length,
          resolved: 0,
          ignored: 0,
          all: items.length,
        },
      },
    }),
  };
}

const sampleItem = {
  fp: "0123456789abcdef",
  source: "api",
  level: "error",
  msg: "Cannot read properties of undefined (reading 'modules')",
  route: "GET /api/courses/[id]/outline",
  status: 500,
  count: 34,
  firstSeen: "2026-11-13T09:05:00.000Z",
  lastSeen: "2026-11-13T09:12:00.000Z",
  firstSeenTruncated: false,
  latest: {
    ts: "2026-11-13T09:12:00.000Z",
    level: "error",
    source: "api",
    msg: "Cannot read properties of undefined (reading 'modules')",
    version: "prod-v1.11.0-2026",
    fp: "0123456789abcdef",
  },
  hourly: new Array(24).fill(0),
  status: "new",
};

describe("ErrorsTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fetches errors with default status=attention on mount", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          items: [sampleItem],
          counts: { attention: 1, resolved: 0, ignored: 0, all: 1 },
        },
      }),
    });

    renderWithProviders(<ErrorsTab />, { locale: "vi" });

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("/api/admin/health/errors");
    });

    expect(
      screen.getByText("Cannot read properties of undefined (reading 'modules')"),
    ).toBeInTheDocument();
    expect(screen.getByText("GET /api/courses/[id]/outline")).toBeInTheDocument();
    expect(screen.getByText("Mới")).toBeInTheDocument();
    expect(screen.getByText("34")).toBeInTheDocument();
  });

  it("renders exactly one link to /admin/health/errors/<fp> per row", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          items: [sampleItem],
          counts: { attention: 1, resolved: 0, ignored: 0, all: 1 },
        },
      }),
    });

    renderWithProviders(<ErrorsTab />, { locale: "vi" });

    await waitFor(() => {
      expect(
        screen.getByText("Cannot read properties of undefined (reading 'modules')"),
      ).toBeInTheDocument();
    });

    const links = screen.getAllByRole("link", { name: "Chi tiết lỗi" });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", `/admin/health/errors/${sampleItem.fp}`);
  });

  it("formats first seen date using short datetime format like TimeMargin", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-11-13T05:00:00.000Z"));

    try {
      const firstSeen = "2026-11-13T02:05:00.000Z";
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            items: [{ ...sampleItem, firstSeen }],
            counts: { attention: 1, resolved: 0, ignored: 0, all: 1 },
          },
        }),
      });

      renderWithProviders(<ErrorsTab />, { locale: "vi" });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });

      const expected = formatLastActive(
        new Date(firstSeen),
        new Date("2026-11-13T05:00:00.000Z"),
        "vi",
      );

      const cell = screen.getByText(expected);
      expect(cell).toBeInTheDocument();
      expect(cell.textContent).toBe(expected);

      const row = cell.closest("tr");
      expect(row).not.toBeNull();
      expect(row?.textContent ?? "").not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("switches to resolved tab and fetches with status=resolved", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          items: [],
          counts: { attention: 1, resolved: 2, ignored: 0, all: 3 },
        },
      }),
    });

    renderWithProviders(<ErrorsTab />, { locale: "vi" });

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          items: [{ ...sampleItem, status: "resolved" }],
          counts: { attention: 1, resolved: 2, ignored: 0, all: 3 },
        },
      }),
    });

    const resolvedBtn = screen.getByText(/Đã sửa/i);
    fireEvent.click(resolvedBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("/api/admin/health/errors?status=resolved");
    });
  });

  it("shows empty state when no errors are found", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          items: [],
          counts: { attention: 0, resolved: 0, ignored: 0, all: 0 },
        },
      }),
    });

    renderWithProviders(<ErrorsTab />, { locale: "vi" });

    await waitFor(() => {
      expect(screen.getByText("Không có lỗi nào phù hợp bộ lọc.")).toBeInTheDocument();
    });
  });

  it("calls PATCH when marking as resolved from row action menu", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          items: [sampleItem],
          counts: { attention: 1, resolved: 0, ignored: 0, all: 1 },
        },
      }),
    });

    renderWithProviders(<ErrorsTab />, { locale: "vi" });

    await waitFor(() => {
      expect(screen.getByText(/Cannot read properties/i)).toBeInTheDocument();
    });

    // Open row actions menu (the ⋯ button)
    const menuBtn = screen.getByRole("button", {
      name: /mở menu thao tác|thao tác/i,
    });
    fireEvent.click(menuBtn);

    // Click "Đánh dấu đã sửa"
    const resolveOption = screen.getByText("Đánh dấu đã sửa");

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { status: "RESOLVED" } }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          items: [{ ...sampleItem, status: "resolved" }],
          counts: { attention: 0, resolved: 1, ignored: 0, all: 1 },
        },
      }),
    });

    fireEvent.click(resolveOption);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        `/api/admin/health/errors/${sampleItem.fp}`,
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "RESOLVED" }),
        }),
      );
    });
  });

  it("debounces search: typing 3 characters quickly sends one request with q=abc", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockFetch.mockResolvedValue(okResponse([]));

      renderWithProviders(<ErrorsTab />, { locale: "vi" });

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
      expect(String(qCalls[0][0])).toContain("q=abc");
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores a stale response that resolves after a newer one", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let resolveOld: (value: unknown) => void = () => {};
      const oldResponse = new Promise((resolve) => {
        resolveOld = resolve;
      });

      mockFetch.mockResolvedValueOnce(okResponse([]));

      renderWithProviders(<ErrorsTab />, { locale: "vi" });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);

      const input = screen.getByRole("searchbox");

      mockFetch.mockReturnValueOnce(oldResponse);
      fireEvent.change(input, { target: { value: "a" } });
      await act(async () => {
        vi.advanceTimersByTime(300);
      });
      expect(mockFetch).toHaveBeenCalledTimes(2);

      mockFetch.mockResolvedValueOnce(okResponse([{ ...sampleItem, msg: "NEW" }]));
      fireEvent.change(input, { target: { value: "ab" } });
      await act(async () => {
        vi.advanceTimersByTime(300);
      });
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(screen.getByText("NEW")).toBeInTheDocument();

      await act(async () => {
        resolveOld(okResponse([{ ...sampleItem, msg: "OLD" }]));
        await vi.advanceTimersByTimeAsync(10);
      });

      expect(screen.queryByText("OLD")).not.toBeInTheDocument();
      expect(screen.getByText("NEW")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
