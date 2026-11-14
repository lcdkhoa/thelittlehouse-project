import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../../test/render";
import TeachCoursesToolbar from "./TeachCoursesToolbar";

const push = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

function renderToolbar(over: Partial<React.ComponentProps<typeof TeachCoursesToolbar>> = {}) {
  return renderWithProviders(
    <TeachCoursesToolbar
      initialQuery=""
      categories={[{ id: "cat1", name: { en: "Math", vi: "Toán" } }]}
      {...over}
    />,
    { locale: "en" },
  );
}

const search = () => screen.getByPlaceholderText("Search your courses...");

const openFilter = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("TeachCoursesToolbar", () => {
  it("Apply đẩy visibility=DRAFT lên URL", async () => {
    const user = userEvent.setup();
    renderToolbar();
    await openFilter(user);
    await user.click(screen.getByRole("button", { name: /^draft$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    expect(push).toHaveBeenCalledWith("/teach/courses?visibility=DRAFT");
  });

  it("Enter trong ô tìm đẩy q lên URL", async () => {
    const user = userEvent.setup();
    renderToolbar();
    await user.type(search(), "algebra{Enter}");
    expect(push).toHaveBeenCalledWith("/teach/courses?q=algebra");
  });

  it("đổi filter giữ nguyên q", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialQuery: "an" });
    await openFilter(user);
    await user.click(screen.getByRole("button", { name: /^draft$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    expect(push).toHaveBeenCalledWith(expect.stringContaining("q=an"));
    expect(push).toHaveBeenCalledWith(expect.stringContaining("visibility=DRAFT"));
  });

  it("đổi filter không mang page sang (về trang 1)", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialQuery: "an" });
    await openFilter(user);
    await user.click(screen.getByRole("button", { name: /^draft$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    expect(push).not.toHaveBeenCalledWith(expect.stringContaining("page="));
  });

  it("xóa ô tìm kiếm gọi navigate với q rỗng", async () => {
    const user = userEvent.setup();
    renderToolbar({ initialQuery: "algebra" });
    const clearButton = screen.getByRole("button", { name: /clear|xóa/i });
    await user.click(clearButton);
    expect(push).toHaveBeenCalledWith("/teach/courses");
  });
});
