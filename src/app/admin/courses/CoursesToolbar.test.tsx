import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../../test/render";
import CoursesToolbar from "./CoursesToolbar";

const push = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

function renderToolbar(over: Partial<React.ComponentProps<typeof CoursesToolbar>> = {}) {
  return renderWithProviders(
    <CoursesToolbar
      initialQuery=""
      categories={[{ id: "cat1", name: { en: "Math", vi: "Toán" } }]}
      owners={[{ id: "u1", name: "Alice", email: "a@x.com" }]}
      {...over}
    />,
    { locale: "en" },
  );
}

const search = () => screen.getByPlaceholderText("Search courses...");

const openFilter = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CoursesToolbar", () => {
  it("pre-fills the search box with the initial query", () => {
    renderToolbar({ initialQuery: "react" });
    expect(search()).toHaveValue("react");
  });

  it("pushes a query string on Enter", async () => {
    const user = userEvent.setup();
    renderToolbar();
    await user.type(search(), "  algebra  {Enter}");
    expect(push).toHaveBeenCalledWith("/admin/courses?q=algebra");
  });

  it("pushes the bare path when the query is blank on Enter", async () => {
    const user = userEvent.setup();
    renderToolbar();
    await user.type(search(), "   {Enter}");
    expect(push).toHaveBeenCalledWith("/admin/courses");
  });

  it("clears the query and keeps filters", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialQuery: "old", initialVisibility: "PUBLIC" });
    await user.click(screen.getByRole("button", { name: /clear/i }));
    expect(search()).toHaveValue("");
    expect(push).toHaveBeenCalledWith("/admin/courses?visibility=PUBLIC");
  });

  it("Apply đẩy filter nhiều giá trị lên URL dạng CSV", async () => {
    const user = userEvent.setup();
    renderToolbar();
    await openFilter(user);
    await user.click(screen.getByRole("button", { name: /^public$/i }));
    await user.click(screen.getByRole("button", { name: /^private$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    expect(push).toHaveBeenCalledWith(expect.stringContaining("visibility="));
    const url = String(push.mock.calls[0][0]);
    expect(url).toMatch(/visibility=PUBLIC%2CPRIVATE|visibility=PRIVATE%2CPUBLIC/);
  });

  it("giữ nguyên từ khoá tìm kiếm khi đổi filter", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialQuery: "an" });
    await openFilter(user);
    await user.click(screen.getByRole("button", { name: /^public$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    expect(push).toHaveBeenCalledWith(expect.stringContaining("q=an"));
  });

  // `Category.name` là cột Json (LocalizedString), KHÔNG phải string. Phải resolve
  // ở CLIENT để đổi ngôn ngữ là nhãn chip đổi theo; resolve ở server thì nhãn
  // đóng băng theo locale lúc render. Không có test này thì một regression về
  // `String(name)` (→ "[object Object]") vẫn xanh.
  it("nhãn chip chủ đề resolve theo locale — en", () => {
    renderToolbar();
    expect(screen.queryByText("[object Object]")).toBeNull();
  });

  it("nhãn chip chủ đề hiện tiếng Anh khi locale = en", async () => {
    const user = userEvent.setup();
    renderToolbar();
    await openFilter(user);
    expect(screen.getByRole("button", { name: /^math$/i })).toBeInTheDocument();
  });

  it("nhãn chip chủ đề hiện tiếng Việt khi locale = vi", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <CoursesToolbar
        initialQuery=""
        categories={[{ id: "cat1", name: { en: "Math", vi: "Toán" } }]}
        owners={[{ id: "u1", name: "Alice", email: "a@x.com" }]}
      />,
      { locale: "vi" },
    );
    await user.click(screen.getByRole("button", { name: /bộ lọc/i }));
    expect(screen.getByRole("button", { name: /^toán$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^math$/i })).toBeNull();
  });

  // Cùng lỗi D-301 đã sửa cho `?filter=overSeats,x`: popup chỉ render chip thuộc
  // options, nên một giá trị URL ngoài options mà vẫn được đếm sẽ làm badge hiện
  // "1" trong khi không chip nào sáng và danh sách thì không bị lọc.
  it("?visibility=DRAFT không được đếm vào badge và không dội lại URL", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialVisibility: "DRAFT" });
    expect(screen.queryByText("1")).toBeNull();
    await openFilter(user);
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    expect(push).toHaveBeenCalledWith("/admin/courses");
  });

  it("một filter hợp lệ THÌ được đếm — chốt test trên không xanh vì badge không bao giờ hiện", () => {
    renderToolbar({ initialVisibility: "PUBLIC" });
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("giữ pageSize khi đổi filter — số dòng/trang không bị reset", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialPageSize: "50" });
    await openFilter(user);
    await user.click(screen.getByRole("button", { name: /^public$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    expect(push).toHaveBeenCalledWith(expect.stringContaining("pageSize=50"));
  });

  it("tìm chủ sở hữu bằng email, không chỉ bằng tên hiển thị", async () => {
    const user = userEvent.setup();
    renderToolbar({
      owners: [
        { id: "u1", name: "Alice", email: "alice@example.com" },
        { id: "u2", name: "Bob", email: "bob@example.com" },
      ],
    });
    await openFilter(user);
    // Ô tìm của nhóm "Chủ sở hữu" là ô thứ hai (nhóm Chủ đề đứng trước).
    const groupSearches = screen.getAllByPlaceholderText(/search in group/i);
    await user.type(groupSearches[groupSearches.length - 1]!, "bob@example");
    expect(screen.getByRole("button", { name: /^bob$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^alice$/i })).toBeNull();
  });

  it("gỡ chip bộ lọc đang áp dụng gọi push với URL đã bỏ nhóm đó", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialVisibility: "PUBLIC" });
    const removeBtn = screen.getByRole("button", {
      name: /gỡ bộ lọc|remove.*visibility/i,
    });
    await user.click(removeBtn);
    expect(push).toHaveBeenCalledWith("/admin/courses");
  });
});
