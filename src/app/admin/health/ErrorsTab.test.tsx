import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import ErrorsTab from "./ErrorsTab";

const mockFetch = vi.fn();
global.fetch = mockFetch;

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
    const todaySeen = new Date().toISOString();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          items: [{ ...sampleItem, firstSeen: todaySeen }],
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

    expect(screen.queryByText("13/11/2026")).not.toBeInTheDocument();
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
});
