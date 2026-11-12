import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, act } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import OrderView from "./OrderView";

const push = vi.fn();
const refresh = vi.fn();
let currentParams = new URLSearchParams("id=LH99887766");

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
  useSearchParams: () => currentParams,
}));

const getSession = vi.fn().mockResolvedValue({ data: null });
vi.mock("@/lib/auth-client", () => ({
  authClient: { getSession: (...args: unknown[]) => getSession(...args) },
}));

function jsonResponse(body: unknown, ok = true, status = ok ? 200 : 400) {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

function renderOrder() {
  return renderWithProviders(
    <SnackbarProvider>
      <OrderView />
    </SnackbarProvider>,
  );
}

describe("OrderView — polling and lifecycle", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    currentParams = new URLSearchParams("id=LH99887766");
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("polls every 5s while pending", async () => {
    vi.mocked(fetch).mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes("/status")) {
        return jsonResponse({
          success: true,
          data: {
            status: "PENDING",
            planKey: "premium",
            amount: 99000,
            provider: "VIETQR",
          },
        });
      }
      return jsonResponse({
        success: true,
        data: {
          id: "cuid123",
          orderCode: "LH99887766",
          planKey: "premium",
          amount: 99000,
          provider: "VIETQR",
          status: "PENDING",
          expiresAt: null,
        },
      });
    });

    renderOrder();

    // Initial mount fetches
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    const initialFetchCount = vi.mocked(fetch).mock.calls.length;
    expect(initialFetchCount).toBeGreaterThanOrEqual(1);

    // Advance 5s -> one polling tick
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(vi.mocked(fetch).mock.calls.length).toBe(initialFetchCount + 1);

    // Advance another 5s -> second polling tick
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(vi.mocked(fetch).mock.calls.length).toBe(initialFetchCount + 2);
  });

  it("stops polling on unmount", async () => {
    vi.mocked(fetch).mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes("/status")) {
        return jsonResponse({
          success: true,
          data: {
            status: "PENDING",
            planKey: "premium",
            amount: 99000,
            provider: "VIETQR",
          },
        });
      }
      return jsonResponse({
        success: true,
        data: {
          id: "cuid123",
          orderCode: "LH99887766",
          planKey: "premium",
          amount: 99000,
          provider: "VIETQR",
          status: "PENDING",
          expiresAt: null,
        },
      });
    });

    const { unmount } = renderOrder();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    const countBeforeUnmount = vi.mocked(fetch).mock.calls.length;

    unmount();

    // Advance 15s after unmount
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15000);
    });

    expect(vi.mocked(fetch).mock.calls.length).toBe(countBeforeUnmount);
  });

  it("skips a tick while the tab is hidden", async () => {
    vi.mocked(fetch).mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes("/status")) {
        return jsonResponse({
          success: true,
          data: {
            status: "PENDING",
            planKey: "premium",
            amount: 99000,
            provider: "VIETQR",
          },
        });
      }
      return jsonResponse({
        success: true,
        data: {
          id: "cuid123",
          orderCode: "LH99887766",
          planKey: "premium",
          amount: 99000,
          provider: "VIETQR",
          status: "PENDING",
          expiresAt: null,
        },
      });
    });

    renderOrder();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    const countBefore = vi.mocked(fetch).mock.calls.length;

    // Simulate tab hidden
    Object.defineProperty(document, "hidden", { value: true, writable: true });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    // No new fetch while hidden
    expect(vi.mocked(fetch).mock.calls.length).toBe(countBefore);

    // Re-surface tab
    Object.defineProperty(document, "hidden", { value: false, writable: true });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });

    expect(vi.mocked(fetch).mock.calls.length).toBe(countBefore + 1);
  });

  it("stops polling once the order is paid and shows the outcome", async () => {
    let callCount = 0;
    vi.mocked(fetch).mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes("/status")) {
        callCount++;
        if (callCount >= 2) {
          return jsonResponse({
            success: true,
            data: {
              status: "PAID",
              planKey: "ultra",
              amount: 529000,
              provider: "VietQR",
            },
          });
        }
        return jsonResponse({
          success: true,
          data: {
            status: "PENDING",
            planKey: "ultra",
            amount: 529000,
            provider: "VietQR",
          },
        });
      }
      return jsonResponse({
        success: true,
        data: {
          id: "cuid123",
          orderCode: "LH99887766",
          planKey: "ultra",
          amount: 529000,
          provider: "VietQR",
          status: "PENDING",
          expiresAt: null,
        },
      });
    });

    renderOrder();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    // Advance 5s -> gets PAID status
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(getSession).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();

    const countWhenPaid = vi.mocked(fetch).mock.calls.length;

    // Breadcrumbs present in PAID outcome
    expect(screen.getByRole("navigation", { name: /breadcrumb/i })).toBeInTheDocument();

    // Advance another 15s -> no more polling
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15000);
    });

    expect(vi.mocked(fetch).mock.calls.length).toBe(countWhenPaid);
  });

  it("copy buttons are visible without hover", async () => {
    vi.mocked(fetch).mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes("/status")) {
        return jsonResponse({
          success: true,
          data: {
            status: "PENDING",
            planKey: "premium",
            amount: 99000,
            provider: "VIETQR",
          },
        });
      }
      return jsonResponse({
        success: true,
        data: {
          id: "cuid123",
          orderCode: "LH99887766",
          planKey: "premium",
          amount: 99000,
          provider: "VIETQR",
          status: "PENDING",
          expiresAt: null,
        },
      });
    });

    renderOrder();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    // Copy buttons with visible text "Copy" or "Sao chép" (not just aria-label on an icon button)
    const copyButtons = screen.getAllByRole("button", { name: /copy|sao chép/i });
    expect(copyButtons.length).toBe(3);
    const visibleCopyTexts = screen.getAllByText(/^copy$/i);
    expect(visibleCopyTexts.length).toBe(3);
  });

  it("qr image keeps the original VietQR url", async () => {
    vi.mocked(fetch).mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes("/status")) {
        return jsonResponse({
          success: true,
          data: {
            status: "PENDING",
            planKey: "premium",
            amount: 99000,
            provider: "VIETQR",
          },
        });
      }
      return jsonResponse({
        success: true,
        data: {
          id: "cuid123",
          orderCode: "LH99887766",
          planKey: "premium",
          amount: 99000,
          provider: "VIETQR",
          status: "PENDING",
          expiresAt: null,
        },
      });
    });

    renderOrder();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    const qrImg = screen.getByRole("img", { name: /vietqr/i });
    expect(qrImg).toHaveAttribute(
      "src",
      "https://img.vietqr.io/image/vcb-1033229653-qr_only.png?amount=99000&addInfo=LH99887766",
    );
  });

  it("renders breadcrumbs, info alert, and discount when applied", async () => {
    vi.mocked(fetch).mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes("/status")) {
        return jsonResponse({
          success: true,
          data: {
            status: "PENDING",
            planKey: "premium",
            amount: 99000,
            provider: "VIETQR",
          },
        });
      }
      return jsonResponse({
        success: true,
        data: {
          id: "cuid123",
          orderCode: "LH99887766",
          planKey: "premium",
          amount: 99000,
          originalAmount: 149000,
          discountAmount: 50000,
          provider: "VIETQR",
          status: "PENDING",
          expiresAt: null,
        },
      });
    });

    renderOrder();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    // Breadcrumbs
    expect(screen.getByRole("navigation", { name: /breadcrumb/i })).toBeInTheDocument();

    // Info alert
    expect(screen.getByText(/exact amount|chính xác số tiền/i)).toBeInTheDocument();

    // Discount line
    expect(screen.getByText(/off|tiết kiệm/i)).toBeInTheDocument();
  });

  it("handles order not found (404 status and by-id) and shows view plans button with icon", async () => {
    vi.mocked(fetch).mockImplementation(async () => jsonResponse({ success: false }, false, 404));

    renderOrder();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByRole("heading", { level: 5 })).toBeInTheDocument();
    const btn = screen.getByRole("link", { name: /khám phá các gói dịch vụ|view plans/i });
    expect(btn).toBeInTheDocument();
    expect(btn.querySelector("svg")).toBeInTheDocument();
  });

  it("times out after 15 minutes: sets EXPIRED, shows orderCode, and omits not-charged message", async () => {
    vi.mocked(fetch).mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes("/status")) {
        return jsonResponse({
          success: true,
          data: {
            status: "PENDING",
            planKey: "premium",
            amount: 99000,
            provider: "VIETQR",
          },
        });
      }
      return jsonResponse({
        success: true,
        data: {
          id: "cuid123",
          orderCode: "LH99887766",
          planKey: "premium",
          amount: 99000,
          provider: "VIETQR",
          status: "PENDING",
          expiresAt: null,
        },
      });
    });

    renderOrder();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    // Advance 15 minutes + 5 seconds to trigger timeout
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15 * 60 * 1000 + 5000);
    });

    // Order code is preserved in failed/expired outcome
    expect(screen.getByText("LH99887766")).toBeInTheDocument();
    // Failure title is present
    expect(screen.getByText(/payment failed|thanh toán gặp lỗi/i)).toBeInTheDocument();
    // QR image is gone
    expect(screen.queryByRole("img", { name: /vietqr/i })).not.toBeInTheDocument();
    expect(document.querySelector('img[src*="img.vietqr.io"]')).toBeNull();
    // Must NOT say you were not charged
    expect(
      screen.queryByText(/không có khoản nào bị trừ|you were not charged/i),
    ).not.toBeInTheDocument();
  });
});
