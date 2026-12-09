import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { waitFor } from "@testing-library/react";
import { renderWithProviders as renderBase, screen, userEvent } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import AdminOrdersPage from "./page";

/**
 * Trang này giữ filter trong client state rồi tự dịch thành query param, nên thứ
 * quan sát được là **URL mà nó gọi API** và **việc nhảy về trang 1**. Test bám vào
 * hai thứ đó, không bám vào state nội bộ.
 */

const replace = vi.fn();
let currentParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => currentParams,
  usePathname: () => "/admin/orders",
}));

function renderPage(): ReturnType<typeof renderBase> {
  const ui: ReactElement = (
    <SnackbarProvider>
      <AdminOrdersPage />
    </SnackbarProvider>
  );
  return renderBase(ui, { locale: "vi" });
}

/** URL của lần gọi API gần nhất (lần đầu là fetch lúc mount). */
function lastFetchUrl(): string {
  const calls = vi.mocked(globalThis.fetch).mock.calls;
  return String(calls[calls.length - 1][0]);
}

const openFilter = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Bộ lọc" }));

const apply = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Áp dụng" }));

/**
 * Trang đọc trang hiện tại qua `useSearchParams()` nhưng effect reset-về-1 lại
 * đọc `window.location.search` (mã có từ trước). Muốn test đúng hiện thực thì
 * phải lái CẢ HAI, nên có helper này.
 */
function setUrl(query: string) {
  currentParams = new URLSearchParams(query);
  window.history.replaceState({}, "", query ? `/admin/orders?${query}` : "/admin/orders");
}

beforeEach(() => {
  setUrl("");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { orders: [], total: 0 } }),
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("/admin/orders — filter → query param", () => {
  it("gửi nhiều trạng thái dưới dạng CSV", async () => {
    const user = userEvent.setup();
    renderPage();

    await openFilter(user);
    await user.click(screen.getByRole("button", { name: "PENDING" }));
    await user.click(screen.getByRole("button", { name: "PAID" }));
    await apply(user);

    expect(lastFetchUrl()).toContain("status=PENDING%2CPAID");
  });

  it("gửi được lọc theo phương thức thanh toán", async () => {
    const user = userEvent.setup();
    renderPage();

    await openFilter(user);
    await user.click(screen.getByRole("button", { name: "VIETQR" }));
    await apply(user);

    expect(lastFetchUrl()).toContain("provider=VIETQR");
  });

  // Nhóm ngày KHÔNG đi thẳng lên URL dưới tên "created": nó phải được dịch thành
  // cặp mốc from/to. Gửi "created=today" thì API bỏ qua và bộ lọc ngày mất tác dụng.
  it("dịch preset ngày thành from/to, không gửi khoá 'created'", async () => {
    const user = userEvent.setup();
    renderPage();

    await openFilter(user);
    await user.click(screen.getByLabelText(/từ ngày/i));
    const todayBtns = await screen.findAllByRole("button", { name: "Hôm nay" });
    await user.click(todayBtns[0]);
    await apply(user);

    const url = lastFetchUrl();
    expect(url).not.toContain("created=");
    expect(url).toContain("from=");
    expect(url).toContain("to=");
  });

  it("preset '7 ngày qua' chỉ có mốc đầu, không có mốc cuối", async () => {
    const user = userEvent.setup();
    renderPage();

    await openFilter(user);
    await user.click(screen.getByLabelText(/từ ngày/i));
    await user.click(await screen.findByRole("button", { name: "7 ngày qua" }));
    await apply(user);

    const url = lastFetchUrl();
    expect(url).toContain("from=");
    expect(url).not.toContain("to=");
  });

  // Hai ô ngày mở sẵn nhưng chưa chọn ngày ⇒ không có mốc nào, nên
  // không được sinh from/to và cũng không được coi là đã đổi bộ lọc.
  it("khoảng ngày chưa chọn mốc thì không thêm mốc nào vào query", async () => {
    const user = userEvent.setup();
    renderPage();

    await openFilter(user);
    await apply(user);

    const url = lastFetchUrl();
    expect(url).not.toContain("from=");
    expect(url).not.toContain("to=");
    expect(url).not.toContain("created=");
  });
});

describe("/admin/orders — đổi filter thì về trang 1", () => {
  it("đang ở trang 2, áp bộ lọc mới ⇒ nhảy về trang 1", async () => {
    setUrl("page=2");
    const user = userEvent.setup();
    renderPage();

    await openFilter(user);
    await user.click(screen.getByRole("button", { name: "PAID" }));
    await apply(user);

    expect(replace).toHaveBeenCalledWith(expect.stringContaining("page=1"));
  });

  // Mở bộ lọc rồi Apply mà chưa chọn ngày thì bộ lọc KHÔNG đổi, nên không
  // được đá người dùng khỏi trang đang xem (bug: nhảy về trang 1 + refetch mà
  // danh sách y nguyên).
  it("khoảng ngày rỗng không làm mất trang đang xem", async () => {
    setUrl("page=2");
    const user = userEvent.setup();
    renderPage();

    await openFilter(user);
    await apply(user);

    expect(replace).not.toHaveBeenCalled();
  });

  it("đang ở trang 1 thì không điều hướng vô ích", async () => {
    const user = userEvent.setup();
    renderPage();

    await openFilter(user);
    await user.click(screen.getByRole("button", { name: "PAID" }));
    await apply(user);

    expect(replace).not.toHaveBeenCalled();
  });
});

const pendingOrder = {
  id: "o1",
  orderCode: "ORD-001",
  planKey: "premium",
  amount: 99000,
  provider: "VIETQR",
  status: "PENDING",
  createdAt: "2026-08-01T00:00:00.000Z",
  user: { name: "An", email: "an@example.com" },
};

async function openActivateConfirmation(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByText("ORD-001"));
  await user.click(screen.getByRole("button", { name: "Kích hoạt" }));
  await user.click(screen.getByRole("button", { name: "Kích hoạt" }));
}

describe("/admin/orders — lỗi GET và PATCH", () => {
  it("routes a GET list failure to the system snackbar", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ success: false, error: "errors.generic" }),
    } as Response);
    renderPage();

    expect(await screen.findByText("Đã có lỗi xảy ra.")).toBeInTheDocument();
  });

  it("shows a PATCH authorization error in the action banner", async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (String(input).startsWith("/api/admin/orders?")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: { orders: [pendingOrder], total: 1 } }),
        } as Response;
      }
      return {
        ok: false,
        status: 401,
        json: async () => ({ success: false, error: "Only administrators can update orders." }),
      } as Response;
    });
    const user = userEvent.setup();
    renderPage();
    await openActivateConfirmation(user);

    expect(await screen.findByText("Only administrators can update orders.")).toBeInTheDocument();
  });

  it("row menu runs activate action on a PENDING order", async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (String(input).startsWith("/api/admin/orders?")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: { orders: [pendingOrder], total: 1 } }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: {} }),
      } as Response;
    });
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("ORD-001");
    const moreBtn = screen.getByRole("button", {
      name: /thao tác cho.*ORD-001|hành động khác.*ORD-001|more.*ORD-001/i,
    });
    await user.click(moreBtn);

    const activateItem = screen.getByRole("menuitem", { name: /kích hoạt|activate/i });
    await user.click(activateItem);

    // Confirm dialog opened
    expect(screen.getByText("Xác nhận kích hoạt")).toBeInTheDocument();
  });

  it("gỡ chip bộ lọc đang áp dụng cập nhật bộ lọc", async () => {
    const user = userEvent.setup();
    renderPage();

    await openFilter(user);
    await user.click(screen.getByRole("button", { name: "VIETQR" }));
    await apply(user);

    expect(lastFetchUrl()).toContain("provider=VIETQR");

    const removeChipBtn = screen.getByRole("button", { name: /gỡ lọc.*phương thức/i });
    await user.click(removeChipBtn);

    expect(lastFetchUrl()).not.toContain("provider=VIETQR");
  });

  it("routes a PATCH 500 response to the system snackbar", async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (String(input).startsWith("/api/admin/orders?")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: { orders: [pendingOrder], total: 1 } }),
        } as Response;
      }
      return {
        ok: false,
        status: 500,
        json: async () => ({ success: false, error: "errors.generic" }),
      } as Response;
    });
    const user = userEvent.setup();
    renderPage();
    await openActivateConfirmation(user);

    await waitFor(() => expect(screen.getByText("Đã có lỗi xảy ra.")).toBeInTheDocument());
  });
});

describe("/admin/orders — loading indicator & viewHref", () => {
  it("renders loading spinner and hides 0 count while initial fetch is in flight", () => {
    vi.mocked(fetch).mockImplementation(() => new Promise(() => {}));
    renderPage();

    expect(screen.getByRole("progressbar", { name: "Đang tải…" })).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("preserves searchParams in row viewHref", async () => {
    setUrl("page=3&status=PAID");
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { orders: [pendingOrder], total: 10 } }),
    } as Response);
    renderPage();

    await screen.findByText("ORD-001");
    const viewLinks = screen.getAllByRole("link", { name: /chi tiết.*ORD-001|chi tiết đơn/i });
    expect(viewLinks[0]).toHaveAttribute("href", expect.stringContaining("page=3"));
    expect(viewLinks[0]).toHaveAttribute("href", expect.stringContaining("status=PAID"));
    expect(viewLinks[0]).toHaveAttribute("href", expect.stringContaining("id=o1"));
  });

  it("renders inside ModernAppPage (single main[data-app-page=list], h1)", async () => {
    const { container } = renderPage();
    await screen.findByText("Không tìm thấy đơn hàng nào.");
    expect(container.querySelectorAll('main[data-app-page="list"]')).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Quản lý đơn hàng");
  });
});
