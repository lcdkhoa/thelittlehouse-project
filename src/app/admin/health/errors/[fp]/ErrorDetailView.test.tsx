import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { formatLastActive } from "@/lib/device-display";
import { renderWithProviders } from "../../../../../../test/render";
import ErrorDetailView from "./ErrorDetailView";

const mockFetch = vi.fn();
global.fetch = mockFetch;

const sampleDetail = {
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
    ts: "2026-11-13T09:12:44.051Z",
    level: "error",
    source: "api",
    msg: "Cannot read properties of undefined (reading 'modules')",
    version: "prod-v1.11.0-2026",
    fp: "0123456789abcdef",
    url: "GET /api/courses/cm8x/outline?share=***",
    requestId: "req_7f3a9c",
    ua: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/142.0.0.0 Mobile Safari/537.36",
    stack: `TypeError: Cannot read properties of undefined (reading 'modules')
    at buildOutline (src/lib/course-outline.ts:88:31)
    at GET (src/app/api/courses/[id]/outline/route.ts:41:22)
    at async AppRouteRouteModule.execute (node_modules/next/dist/server/future/route-modules/app-route/module.js:254:26)
    at async doRender (node_modules/next/dist/server/base-server.js:1438:30)`,
  },
  hourly: new Array(24).fill(1),
  status: "new",
  issue: null,
};

describe("ErrorDetailView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fetches error detail, hides node_modules stack lines by default, and reveals on click", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: sampleDetail }),
    });

    renderWithProviders(<ErrorDetailView fp="0123456789abcdef" />, { locale: "vi" });

    await waitFor(() => {
      expect(
        screen.getByText("Cannot read properties of undefined (reading 'modules')"),
      ).toBeInTheDocument();
    });

    expect(screen.getByText("req_7f3a9c")).toBeInTheDocument();
    expect(screen.getByText(/Chrome 142 · Android/i)).toBeInTheDocument();

    // node_modules lines should be hidden initially
    expect(screen.queryByText(/AppRouteRouteModule\.execute/i)).not.toBeInTheDocument();
    expect(screen.getByText("Hiện 2 dòng thư viện")).toBeInTheDocument();

    // Click button to reveal
    fireEvent.click(screen.getByText("Hiện 2 dòng thư viện"));
    expect(screen.getByText(/AppRouteRouteModule\.execute/i)).toBeInTheDocument();
    expect(screen.getByText("Ẩn 2 dòng thư viện")).toBeInTheDocument();
  });

  it("displays METHOD url in Request row when method is provided", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          ...sampleDetail,
          latest: {
            ...sampleDetail.latest,
            method: "POST",
            url: "/api/courses/outline",
          },
        },
      }),
    });

    renderWithProviders(<ErrorDetailView fp="0123456789abcdef" />, { locale: "vi" });

    await waitFor(() => {
      expect(screen.getByText("POST /api/courses/outline")).toBeInTheDocument();
    });
  });

  it("shows regressed banner when status is regressed", async () => {
    const regressedData = {
      ...sampleDetail,
      status: "regressed",
      issue: {
        status: "RESOLVED",
        resolvedAt: "2026-11-10T10:00:00.000Z",
        resolvedVersion: "v1.10.14",
      },
    };

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: regressedData }),
    });

    renderWithProviders(<ErrorDetailView fp="0123456789abcdef" />, { locale: "vi" });

    await waitFor(() => {
      expect(
        screen.getByText(/Đã sửa ở bản v1\.10\.14, xuất hiện lại ở bản prod-v1\.11\.0-2026/i),
      ).toBeInTheDocument();
    });
  });

  it("renders 404 empty state when error group is not found", async () => {
    mockFetch.mockResolvedValueOnce({
      status: 404,
      ok: false,
      json: async () => ({ success: false, error: "Error group not found" }),
    });

    renderWithProviders(<ErrorDetailView fp="unknownfp1234567" />, { locale: "vi" });

    await waitFor(() => {
      expect(
        screen.getByText("Không tìm thấy lỗi tương ứng với dấu vân tay này."),
      ).toBeInTheDocument();
    });

    expect(screen.getByRole("link", { name: "Quay lại danh sách lỗi" })).toHaveAttribute(
      "href",
      "/admin/health?tab=errors",
    );
  });

  it("calls PATCH endpoint when clicking Mark as resolved", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: sampleDetail }),
    });

    renderWithProviders(<ErrorDetailView fp="0123456789abcdef" />, { locale: "vi" });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Đánh dấu đã sửa/i })).toBeInTheDocument();
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { status: "RESOLVED" } }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { ...sampleDetail, status: "resolved" },
      }),
    });

    const resolveBtn = screen.getByRole("button", { name: /Đánh dấu đã sửa/i });
    fireEvent.click(resolveBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/admin/health/errors/0123456789abcdef",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "RESOLVED" }),
        }),
      );
    });
  });

  it("formats summary first/last seen with formatLastActive instead of raw dates", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-11-13T05:00:00.000Z"));
    try {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            ...sampleDetail,
            firstSeen: "2026-11-13T02:05:00.000Z",
            lastSeen: "2026-11-13T02:12:00.000Z",
          },
        }),
      });

      renderWithProviders(<ErrorDetailView fp="0123456789abcdef" />, { locale: "vi" });

      const expectedFirst = formatLastActive(
        new Date("2026-11-13T02:05:00.000Z"),
        new Date("2026-11-13T05:00:00.000Z"),
        "vi",
      );
      const expectedLast = formatLastActive(
        new Date("2026-11-13T02:12:00.000Z"),
        new Date("2026-11-13T05:00:00.000Z"),
        "vi",
      );

      const summary = await waitFor(() => {
        return screen.getByText((_content, element) => {
          if (!element) return false;
          if (!element.textContent?.includes("lần đầu")) return false;
          return !Array.from(element.children).some((child) =>
            child.textContent?.includes("lần đầu"),
          );
        });
      });

      expect(summary.textContent).toContain(expectedFirst);
      expect(summary.textContent).toContain(expectedLast);
      expect(summary.textContent).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders inside ModernAppPage (single main[data-app-page=list], h1, no breadcrumb)", async () => {
    const { container } = renderWithProviders(<ErrorDetailView fp="fp-1" />);
    await screen.findByRole("heading", { level: 1 });
    expect(container.querySelectorAll('main[data-app-page="list"]')).toHaveLength(1);
    expect(container.querySelector('nav[aria-label="breadcrumb"]')).toBeNull();
  });
});
