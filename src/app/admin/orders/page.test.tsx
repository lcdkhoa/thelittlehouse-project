import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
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
    await user.click(screen.getByRole("button", { name: "Hôm nay" }));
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
    await user.click(screen.getByRole("button", { name: "7 ngày qua" }));
    await apply(user);

    const url = lastFetchUrl();
    expect(url).toContain("from=");
    expect(url).not.toContain("to=");
  });

  // Bấm "Tuỳ chỉnh" chỉ mở ô chọn khoảng. Chưa chọn ngày ⇒ không có mốc nào, nên
  // không được sinh from/to và cũng không được coi là đã đổi bộ lọc.
  it("'Tuỳ chỉnh' chưa chọn ngày thì không thêm mốc nào vào query", async () => {
    const user = userEvent.setup();
    renderPage();

    await openFilter(user);
    await user.click(screen.getByRole("button", { name: "Tuỳ chỉnh" }));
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

  // Bấm "Tuỳ chỉnh" rồi Apply mà chưa chọn ngày thì bộ lọc KHÔNG đổi, nên không
  // được đá người dùng khỏi trang đang xem (bug: nhảy về trang 1 + refetch mà
  // danh sách y nguyên).
  it("'Tuỳ chỉnh' rỗng không làm mất trang đang xem", async () => {
    setUrl("page=2");
    const user = userEvent.setup();
    renderPage();

    await openFilter(user);
    await user.click(screen.getByRole("button", { name: "Tuỳ chỉnh" }));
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
