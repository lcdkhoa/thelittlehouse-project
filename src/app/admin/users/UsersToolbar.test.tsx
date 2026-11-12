import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import UsersToolbar, { CreateDemoAccountsButton } from "./UsersToolbar";

const push = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

function renderToolbar(over: Partial<React.ComponentProps<typeof UsersToolbar>> = {}) {
  return renderWithProviders(
    <SnackbarProvider>
      <UsersToolbar
        initialQuery=""
        initialRole=""
        initialStatus=""
        initialFilter=""
        initialTier=""
        {...over}
      />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

const search = () => screen.getByPlaceholderText("Search by name or email");

const openFilter = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("UsersToolbar — seeding from the URL", () => {
  it("shows the active query", () => {
    renderToolbar({ initialQuery: "khoa" });

    expect(search()).toHaveValue("khoa");
  });

  it("shows a badge when filters are already applied from the URL", () => {
    renderToolbar({ initialRole: "teacher", initialStatus: "banned" });

    expect(screen.getByText("2")).toBeInTheDocument();
  });
});

describe("UsersToolbar — searching", () => {
  it("navigates on Enter with the query in the URL", async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.type(search(), "khoa{Enter}");

    expect(push).toHaveBeenCalledWith("/admin/users?q=khoa");
  });

  it("does not navigate while the user is still typing", async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.type(search(), "kho");

    expect(push).not.toHaveBeenCalled();
  });

  it("trims the query before putting it in the URL", async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.type(search(), "  khoa  {Enter}");

    expect(push).toHaveBeenCalledWith("/admin/users?q=khoa");
  });

  it("drops a whitespace-only query rather than filtering on it", async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.type(search(), "   {Enter}");

    expect(push).toHaveBeenCalledWith("/admin/users");
  });

  it("keeps the existing role and status when searching", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialRole: "teacher", initialStatus: "active" });

    await user.type(search(), "khoa{Enter}");

    expect(push).toHaveBeenCalledWith("/admin/users?q=khoa&role=teacher&status=active");
  });

  it("clears the query and navigates when the search box is cleared", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialQuery: "khoa", initialRole: "teacher" });

    await user.click(screen.getByRole("button", { name: /clear/i }));

    expect(search()).toHaveValue("");
    expect(push).toHaveBeenCalledWith("/admin/users?role=teacher");
  });
});

describe("UsersToolbar — demo accounts button", () => {
  it("the demo-accounts button carries an icon", () => {
    renderToolbar();

    const button = screen.getByRole("button", { name: /create demo accounts/i });

    expect(button.querySelector("svg")).toBeInTheDocument();
  });
});

describe("UsersToolbar — ModernFilter", () => {
  it("Apply đẩy filter nhiều giá trị lên URL dạng CSV", async () => {
    const user = userEvent.setup();
    renderToolbar();
    await openFilter(user);
    await user.click(screen.getByRole("button", { name: /giáo viên|teacher/i }));
    await user.click(screen.getByRole("button", { name: /học sinh|student/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    expect(push).toHaveBeenCalledWith(expect.stringContaining("role=teacher%2Cstudent"));
  });

  it("giữ nguyên từ khoá tìm kiếm khi đổi filter", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialQuery: "an" });
    await openFilter(user);
    await user.click(screen.getByRole("button", { name: /giáo viên|teacher/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    expect(push).toHaveBeenCalledWith(expect.stringContaining("q=an"));
  });

  it("navigates with the over-seat filter", async () => {
    const user = userEvent.setup();
    renderToolbar();
    await openFilter(user);
    await user.click(screen.getByRole("button", { name: /over seat|vượt/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    expect(push).toHaveBeenCalledWith(expect.stringContaining("filter=overSeats"));
  });

  it("keeps an unsubmitted search box value when a filter is applied", async () => {
    const user = userEvent.setup();
    renderToolbar();
    await user.type(search(), "khoa");
    await openFilter(user);
    await user.click(screen.getByRole("button", { name: /^admin$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    expect(push).toHaveBeenCalledWith(expect.stringContaining("q=khoa"));
    expect(push).toHaveBeenCalledWith(expect.stringContaining("role=admin"));
  });

  it("Reset clears filters from the URL", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialRole: "teacher", initialStatus: "banned" });
    await openFilter(user);
    await user.click(screen.getByRole("button", { name: /xoá lọc|clear|đặt lại|reset/i }));
    expect(push).toHaveBeenCalledWith("/admin/users");
  });
});

describe("UsersToolbar — ActiveFilterChips", () => {
  it("filter chip removes role filter", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialRole: "teacher" });

    const removeBtn = screen.getByRole("button", { name: /remove.*role|gỡ.*vai trò/i });
    await user.click(removeBtn);

    expect(push).toHaveBeenCalledWith("/admin/users");
  });
});

/**
 * Đ-7 — hộp tìm kiếm ở toolbar cố ý KHÔNG có nhãn nhìn thấy, nhưng `placeholder`
 * không phải tên khả truy cập (nó biến mất khi người dùng gõ). Nhãn ẩn tái dùng
 * đúng chuỗi placeholder, không thêm khoá i18n mới.
 */
describe("UsersToolbar — tên khả truy cập (Đ-7)", () => {
  it("hộp tìm kiếm tìm được bằng nhãn, và đó chính là cái <input>", () => {
    renderToolbar();
    expect(screen.getByLabelText("Search by name or email")).toBeInstanceOf(HTMLInputElement);
  });
});

describe("CreateDemoAccountsButton — mobile collapse", () => {
  it("renders with aria-label and collapsed text span on xs", () => {
    renderWithProviders(
      <SnackbarProvider>
        <CreateDemoAccountsButton />
      </SnackbarProvider>,
    );
    const btn = screen.getByRole("button", { name: /tạo tài khoản demo|create demo/i });
    expect(btn).toBeInTheDocument();
    expect(btn.querySelector(".lh-admin-btn-label")).toBeInTheDocument();
  });
});
