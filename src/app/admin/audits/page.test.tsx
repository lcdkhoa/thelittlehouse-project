import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { renderWithProviders, screen, userEvent } from "../../../../test/render";
import AdminAuditsPage from "./page";

/**
 * Như `/admin/orders`: filter nằm trong client state, nên thứ quan sát được là
 * **URL gọi API** và **link phân trang** (phải mang theo filter, trừ nhóm ngày đã
 * được dịch thành from/to).
 */

const replace = vi.fn();
let currentParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => currentParams,
  usePathname: () => "/admin/audits",
}));

const snackbar = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/contexts/SnackbarContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SnackbarContext")>(
    "@/contexts/SnackbarContext",
  );
  return { ...actual, useSnackbar: () => snackbar };
});

function setUrl(query: string) {
  currentParams = new URLSearchParams(query);
  window.history.replaceState({}, "", query ? `/admin/audits?${query}` : "/admin/audits");
}

function lastFetchUrl(): string {
  const calls = vi.mocked(globalThis.fetch).mock.calls;
  return String(calls[calls.length - 1][0]);
}

const openFilter = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Bộ lọc" }));

const apply = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Áp dụng" }));

function stubFetch(total = 0) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          total,
          logs:
            total > 0
              ? [
                  {
                    id: "l1",
                    actorEmail: "admin@x.vn",
                    resource: "user",
                    action: "user.ban",
                    targetId: "u1",
                    targetLabel: "Ai đó",
                    detail: null,
                    createdAt: "2026-07-30T10:00:00.000Z",
                  },
                ]
              : [],
        },
      }),
    }),
  );
}

beforeEach(() => {
  setUrl("");
  stubFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("/admin/audits — filter → query param", () => {
  // Cột `resource` có index từ D-156 nhưng trước epic này UI không lọc được.
  it("lọc theo nhiều đối tượng dưới dạng CSV", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminAuditsPage />, { locale: "vi" });

    await openFilter(user);
    await user.click(screen.getByRole("button", { name: "Người dùng" }));
    await user.click(screen.getByRole("button", { name: "Đơn hàng" }));
    await apply(user);

    expect(lastFetchUrl()).toContain("resource=user%2Corder");
  });

  // Nhóm "Hành động" có hàng chục giá trị nên bật `searchable`; ô tìm chỉ thu hẹp
  // danh sách hiển thị, chọn xong vẫn phải ra đúng giá trị máy đọc được.
  it("ô tìm trong nhóm Hành động thu hẹp danh sách rồi chọn được", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminAuditsPage />, { locale: "vi" });

    await openFilter(user);
    await user.type(screen.getByPlaceholderText("Tìm trong nhóm…"), "Khoá người dùng");

    expect(screen.queryByRole("button", { name: "Tạo gói" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Khoá người dùng" }));
    await apply(user);

    expect(lastFetchUrl()).toContain("action=user.ban");
  });

  it("dịch preset ngày thành from/to, không gửi khoá 'created'", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminAuditsPage />, { locale: "vi" });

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

  it("khoảng ngày chưa chọn mốc thì không thêm mốc nào", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminAuditsPage />, { locale: "vi" });

    await openFilter(user);
    await apply(user);

    const url = lastFetchUrl();
    expect(url).not.toContain("from=");
    expect(url).not.toContain("created=");
  });

  it("gỡ chip bộ lọc đang áp dụng cập nhật bộ lọc", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminAuditsPage />, { locale: "vi" });

    await openFilter(user);
    await user.click(screen.getByRole("button", { name: "Người dùng" }));
    await apply(user);

    expect(lastFetchUrl()).toContain("resource=user");

    const removeChipBtn = screen.getByRole("button", { name: /gỡ lọc.*đối tượng/i });
    await user.click(removeChipBtn);

    expect(lastFetchUrl()).not.toContain("resource=user");
  });
});

describe("/admin/audits — phân trang giữ filter", () => {
  // `tableParams`: link sang trang sau phải mang filter, nếu không người dùng sang
  // trang 2 là mất điều kiện lọc. Nhóm ngày bị loại vì nó không phải param của API.
  it("link trang sau mang theo resource nhưng KHÔNG mang 'created'", async () => {
    stubFetch(50);
    const user = userEvent.setup();
    renderWithProviders(<AdminAuditsPage />, { locale: "vi" });

    await openFilter(user);
    await user.click(screen.getByRole("button", { name: "Người dùng" }));
    await user.click(screen.getByLabelText(/từ ngày/i));
    const todayBtns = await screen.findAllByRole("button", { name: "Hôm nay" });
    await user.click(todayBtns[0]);
    await apply(user);

    const hrefs = screen
      .getAllByRole("link")
      .map((a) => a.getAttribute("href") ?? "")
      .filter((h) => h.includes("page="));

    expect(hrefs.length).toBeGreaterThan(0);
    expect(hrefs.every((h) => h.includes("resource=user"))).toBe(true);
    expect(hrefs.some((h) => h.includes("created="))).toBe(false);
  });
});

describe("/admin/audits — đổi filter thì về trang 1", () => {
  it("đang ở trang 2, áp bộ lọc mới ⇒ nhảy về trang 1", async () => {
    setUrl("page=2");
    const user = userEvent.setup();
    renderWithProviders(<AdminAuditsPage />, { locale: "vi" });

    await openFilter(user);
    await user.click(screen.getByRole("button", { name: "Người dùng" }));
    await apply(user);

    expect(replace).toHaveBeenCalledWith(expect.stringContaining("page=1"));
  });

  it("đang ở trang 1 thì không điều hướng vô ích", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminAuditsPage />, { locale: "vi" });

    await openFilter(user);
    await user.click(screen.getByRole("button", { name: "Người dùng" }));
    await apply(user);

    expect(replace).not.toHaveBeenCalled();
  });
});

/**
 * D-321 / F4 — một GET danh sách hỏng là lỗi **hệ thống** (tầng 3), không phải
 * lỗi của form: không ô nào sai, không có gì để sửa. `/admin/orders` đã cố ý
 * chọn toast cho đúng ca này; `/admin/audits` còn dựng banner nên hai trang
 * song sinh báo lỗi hai kiểu.
 */
describe("/admin/audits — GET hỏng", () => {
  it("đưa lỗi tải danh sách ra toast hệ thống, không phải banner trong trang", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    renderWithProviders(<AdminAuditsPage />, { locale: "vi" });

    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith("Đã có lỗi xảy ra."));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("không báo gì khi request bị huỷ vì filter đổi", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError")));
    renderWithProviders(<AdminAuditsPage />, { locale: "vi" });

    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it("renders inside ModernAppPage (single main[data-app-page=list], h1, no breadcrumb)", async () => {
    const { container } = renderWithProviders(<AdminAuditsPage />, { locale: "vi" });
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    const mains = container.querySelectorAll("main[data-app-page='list']");
    expect(mains).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Nhật ký hệ thống");
    expect(container.querySelector('nav[aria-label="breadcrumb"]')).toBeNull();
  });
});
