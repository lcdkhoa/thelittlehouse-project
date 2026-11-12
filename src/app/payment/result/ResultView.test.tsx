import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, act } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import ResultView from "./ResultView";

const push = vi.fn();
const refresh = vi.fn();
let currentParams = new URLSearchParams("vnp_TxnRef=LH11223344");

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

describe("ResultView — polling and outcomes", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    Object.defineProperty(document, "hidden", { value: false, writable: true, configurable: true });
    currentParams = new URLSearchParams("vnp_TxnRef=LH11223344");
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("reads vnp_TxnRef and polls order status", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({
        success: true,
        data: {
          status: "PENDING",
          planKey: "premium",
          amount: 99000,
          provider: "VNPAY",
        },
      }),
    );

    renderWithProviders(<ResultView />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(fetch).toHaveBeenCalledWith("/api/payments/orders/LH11223344/status");

    // Advance 2s (intervalTime in ResultView is 2000ms)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("does not invent receipt data while the order is unknown", async () => {
    // Hang fetch so it stays in verifying without orderData
    vi.mocked(fetch).mockImplementation(() => new Promise(() => {}));

    renderWithProviders(<ResultView />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByText("LH11223344")).toBeInTheDocument();
    // Must NOT invent 0 ₫ or PREMIUM
    expect(screen.queryByText(/0\s*₫|0đ|\$0/)).not.toBeInTheDocument();
    expect(screen.queryByText("PREMIUM")).not.toBeInTheDocument();
  });

  it("shows failure for EXPIRED and stops polling", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({
        success: true,
        data: {
          status: "EXPIRED",
          planKey: "premium",
          amount: 99000,
          provider: "VNPAY",
        },
      }),
    );

    renderWithProviders(<ResultView />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByText(/payment failed/i)).toBeInTheDocument();

    const fetchCount = vi.mocked(fetch).mock.calls.length;

    // Advance 6s -> no more polling
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });

    expect(vi.mocked(fetch).mock.calls.length).toBe(fetchCount);
  });

  it("failed gateway result says the customer was not charged", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({
        success: true,
        data: {
          status: "FAILED",
          planKey: "premium",
          amount: 99000,
          provider: "VNPAY",
        },
      }),
    );

    renderWithProviders(<ResultView />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByText(/you were not charged|không có khoản nào bị trừ/i)).toBeInTheDocument();
  });

  it("stops polling on unmount", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse({
        success: true,
        data: {
          status: "PENDING",
          planKey: "premium",
          amount: 99000,
          provider: "VNPAY",
        },
      }),
    );

    const { unmount } = renderWithProviders(<ResultView />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    const countBeforeUnmount = vi.mocked(fetch).mock.calls.length;

    unmount();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });

    expect(vi.mocked(fetch).mock.calls.length).toBe(countBeforeUnmount);
  });
});
