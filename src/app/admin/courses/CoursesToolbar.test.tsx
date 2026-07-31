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
});
