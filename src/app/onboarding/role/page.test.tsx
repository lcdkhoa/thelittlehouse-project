import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OnboardingConsentProvider } from "../OnboardingConsentContext";
import { LocaleProvider } from "@/contexts/LocaleContext";
import OnboardingRolePage from "./page";

/**
 * Cổng chọn vai trò (D-326). Bọc `LocaleProvider` là bắt buộc — thiếu nó `t()`
 * trả về chính cái key và mọi assertion theo chữ tiếng Việt sẽ trượt (bẫy đã
 * trả giá ở D-325).
 */

const push = vi.fn();
const refresh = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push, refresh }) }));

// Đăng xuất đi qua AuthContext (không gọi thẳng authClient) để nó đánh dấu
// "chủ động đăng xuất" cho SessionSentinel biết mà không giành đường điều hướng.
const signOut = vi.fn();
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ signOut }) }));

function renderPage() {
  return render(
    <LocaleProvider>
      <OnboardingRolePage />
    </LocaleProvider>,
  );
}

describe("OnboardingRolePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { id: "u1", role: "teacher" } }),
    }) as unknown as typeof fetch;
  });

  it("gửi đúng vai trò giáo viên rồi mới điều hướng", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^Giáo viên/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/teach"));
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/account/role",
      expect.objectContaining({ body: JSON.stringify({ role: "teacher" }) }),
    );
  });

  it("chọn học sinh thì về trang học tập cá nhân (/my-learning) (D-433)", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^Học sinh/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/my-learning"));
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/account/role",
      expect.objectContaining({ body: JSON.stringify({ role: "student" }) }),
    );
  });

  it("lỗi mạng thì hiện banner và KHÔNG điều hướng — nếu không người dùng bị đá về đây ngay", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }) as never;
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^Học sinh/ }));
    expect(await screen.findByText(/Không lưu được lựa chọn/i)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("sau lỗi vẫn bấm lại được — không được kẹt ở trạng thái đang lưu", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("offline")) as never;
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^Học sinh/ }));
    expect(await screen.findByText(/Không lưu được lựa chọn/i)).toBeInTheDocument();

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { id: "u1", role: "student" } }),
    }) as never;
    fireEvent.click(screen.getByRole("button", { name: /^Học sinh/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/my-learning"));
  });

  it("double-click chỉ gửi một lần — hai lần đóng dấu là hai lần ghi thừa", async () => {
    renderPage();
    const btn = screen.getByRole("button", { name: /^Giáo viên/ });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("luôn còn đường đăng xuất — cổng không được khoá kín", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Đăng xuất/i }));
    await waitFor(() => expect(signOut).toHaveBeenCalled());
  });

  it("đăng xuất rồi ĐIỀU HƯỚNG về trang chủ — chỉ xoá session mà đứng lại là bug đã gặp", async () => {
    signOut.mockResolvedValue(undefined);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Đăng xuất/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    expect(refresh).toHaveBeenCalled();
  });

  // Bug 2026-08-16: tài khoản Google tạo từ GIỮA một link chia sẻ bị đá qua cổng
  // này, và cổng đánh rơi đích ⇒ người dùng hạ cánh ở /courses, không hiểu gì.
  describe("giữ ?next= sau khi chọn vai trò", () => {
    const SHARE = "/courses/he-tieu-hoa/learn?share=abc123";

    /** jsdom cho `window === globalThis`, nên stub `location` là đủ. */
    function withSearch(search: string) {
      vi.stubGlobal("location", { ...window.location, search });
    }

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("học sinh đi tới next", async () => {
      withSearch(`?next=${encodeURIComponent(SHARE)}`);
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /^Học sinh/ }));
      await waitFor(() => expect(push).toHaveBeenCalledWith(SHARE));
    });

    // Cố ý: người tự khai là giáo viên đang dựng chỗ soạn bài, không phải đi học.
    it("giáo viên vẫn về /teach dù có next", async () => {
      withSearch(`?next=${encodeURIComponent(SHARE)}`);
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /^Giáo viên/ }));
      await waitFor(() => expect(push).toHaveBeenCalledWith("/teach"));
    });

    it("từ chối next trỏ ra ngoài (open redirect)", async () => {
      withSearch("?next=https%3A%2F%2Fevil.com");
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /^Học sinh/ }));
      await waitFor(() => expect(push).toHaveBeenCalledWith("/my-learning"));
    });
  });

  it("điều hướng SAU khi session đã xoá xong — đi sớm là server vẫn thấy đăng nhập", async () => {
    const order: string[] = [];
    signOut.mockImplementation(async () => {
      order.push("signOut");
    });
    push.mockImplementation(() => {
      order.push("push");
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Đăng xuất/i }));
    await waitFor(() => expect(order).toEqual(["signOut", "push"]));
  });

  it("hiện tiêu đề mới của cổng chọn vai trò", () => {
    renderPage();
    expect(screen.getByText("Bạn đến để dạy hay để học?")).toBeInTheDocument();
  });

  it("mỗi thẻ chỉ kể 3 bước của đúng vai trò đó", () => {
    renderPage();
    const teacher = screen.getByRole("button", { name: /^Giáo viên/ });
    expect(within(teacher).getByText("Mở lớp và gửi link")).toBeInTheDocument();
    expect(within(teacher).queryByText("Học bài đầu tiên")).toBeNull();

    const student = screen.getByRole("button", { name: /^Học sinh/ });
    expect(within(student).getByText("Học bài đầu tiên")).toBeInTheDocument();
    expect(within(student).queryByText("Tạo khoá học")).toBeNull();
  });

  // R-04 / D-464: chưa tick mà bấm thẻ thì KHÔNG được gọi API (D-317: tô đỏ ô
  // tick + đưa con trỏ về đó, thẻ vẫn bấm được — không disable nút).
  describe("consent tại cổng (R-04 / D-464)", () => {
    function renderWithConsent() {
      return render(
        <LocaleProvider>
          <OnboardingConsentProvider needsConsent>
            <OnboardingRolePage />
          </OnboardingConsentProvider>
        </LocaleProvider>,
      );
    }

    const consentBox = () => screen.getByRole("checkbox");

    it("needsConsent: bấm vai trò khi chưa tick KHÔNG gọi fetch và tô đỏ ô tick", () => {
      renderWithConsent();
      fireEvent.click(screen.getByRole("button", { name: /^Học sinh/ }));

      expect(global.fetch).not.toHaveBeenCalled();
      expect(consentBox()).toHaveAttribute("aria-invalid", "true");
      expect(document.activeElement).toBe(consentBox());
    });

    it("needsConsent: tick rồi chọn thì gửi kèm acceptTerms: true", async () => {
      renderWithConsent();
      fireEvent.click(consentBox());
      expect(consentBox()).toBeChecked();

      fireEvent.click(screen.getByRole("button", { name: /^Giáo viên/ }));
      await waitFor(() => expect(push).toHaveBeenCalledWith("/teach"));
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/account/role",
        expect.objectContaining({ body: JSON.stringify({ role: "teacher", acceptTerms: true }) }),
      );
    });

    it("needsConsent: server TERMS_NOT_ACCEPTED tô đỏ lại ô tick và mở khoá thẻ", async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ success: false, error: "TERMS_NOT_ACCEPTED", field: "acceptTerms" }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          ),
        ) as unknown as typeof fetch;

      renderWithConsent();
      fireEvent.click(consentBox());
      fireEvent.click(screen.getByRole("button", { name: /^Học sinh/ }));

      await waitFor(() => expect(consentBox()).toHaveAttribute("aria-invalid", "true"));
      expect(document.activeElement).toBe(consentBox());
      expect(screen.queryByText(/Không lưu được lựa chọn/i)).toBeNull();
      expect(push).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.getByRole("button", { name: /^Học sinh/ })).toBeEnabled());
    });

    it("không cần consent: không có ô tick và body chỉ có role", async () => {
      renderPage();
      expect(screen.queryByRole("checkbox")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: /^Học sinh/ }));
      await waitFor(() => expect(push).toHaveBeenCalledWith("/my-learning"));
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/account/role",
        expect.objectContaining({ body: JSON.stringify({ role: "student" }) }),
      );
    });
  });
});
