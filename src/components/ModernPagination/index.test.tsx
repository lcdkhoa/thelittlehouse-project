import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernPagination from "./index";

const push = vi.fn();
vi.mock("next/navigation", async (orig) => {
  const actual = (await orig()) as Record<string, unknown>;
  return { ...actual, useRouter: () => ({ push }) };
});

/**
 * ModernPagination — the shared pager. URL mode renders real <Link>s; client mode
 * (onPageChange) renders buttons. We assert canonical hrefs, callbacks, disabled
 * edges, clamping, and the caption readers see.
 */
describe("<ModernPagination />", () => {
  it("renders nothing when there are zero items", () => {
    const { container } = renderWithProviders(
      <ModernPagination page={1} pageSize={10} total={0} basePath="/x" />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the showing caption", () => {
    renderWithProviders(
      <ModernPagination page={2} pageSize={10} total={35} basePath="/teach/students" />,
      { locale: "vi" },
    );
    // page 2 of size 10 over 35 → items 11–20 of 35
    expect(screen.getByText(/Hiển thị/)).toHaveTextContent("Hiển thị 11–20 trên 35");
  });

  it("page-1 links omit the page param; later pages set it, preserving other params", () => {
    renderWithProviders(
      <ModernPagination
        page={1}
        pageSize={10}
        total={30}
        basePath="/teach/students"
        params={{ q: "ann" }}
      />,
    );
    const links = screen.getAllByRole("link") as HTMLAnchorElement[];
    const hrefs = links.map((a) => a.getAttribute("href"));
    // Page 2 link keeps the query and adds page=2.
    expect(hrefs).toContain("/teach/students?q=ann&page=2");
    // The active page 1 does not encode page=1 anywhere.
    expect(hrefs.every((h) => !h?.includes("page=1"))).toBe(true);
  });

  it("hides page numbers when there is only one page, but still shows the caption", () => {
    renderWithProviders(<ModernPagination page={1} pageSize={10} total={10} basePath="/x" />, {
      locale: "vi",
    });
    expect(screen.getByText(/Hiển thị/)).toHaveTextContent("Hiển thị 1–10 trên 10");
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("shows the rows-per-page dropdown only for 2+ options, and navigating resets to page 1", async () => {
    const user = userEvent.setup();
    push.mockClear();
    renderWithProviders(
      <ModernPagination
        page={3}
        pageSize={10}
        total={200}
        basePath="/admin/users"
        pageSizeOptions={[10, 20, 50]}
        defaultPageSize={10}
      />,
    );
    const select = screen.getByRole("combobox");
    await user.click(select);
    await user.click(await screen.findByRole("option", { name: /50/ }));
    // Changing size navigates to page 1 with the new size param.
    expect(push).toHaveBeenCalledWith("/admin/users?pageSize=50");
  });

  it("omits the size dropdown when only one option is given", () => {
    renderWithProviders(
      <ModernPagination page={1} pageSize={10} total={30} basePath="/x" pageSizeOptions={[10]} />,
    );
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("hides the caption when hideLabel is set", () => {
    renderWithProviders(
      <ModernPagination page={1} pageSize={10} total={30} basePath="/x" hideLabel />,
    );
    expect(screen.queryByText(/Hiển thị/)).not.toBeInTheDocument();
  });

  it("client mode calls onPageChange and renders no links", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    renderWithProviders(
      <ModernPagination page={1} pageSize={10} total={30} onPageChange={onPageChange} />,
    );
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Go to page 2" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("disables previous on the first page and next on the last page", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    const { unmount } = renderWithProviders(
      <ModernPagination page={1} pageSize={10} total={30} onPageChange={onPageChange} />,
      { locale: "vi" },
    );
    const prev = screen.getByText("Trước");
    expect(prev).toHaveAttribute("aria-disabled", "true");
    await user.click(prev);
    expect(onPageChange).not.toHaveBeenCalled();
    unmount();

    renderWithProviders(
      <ModernPagination page={3} pageSize={10} total={30} onPageChange={onPageChange} />,
      { locale: "vi" },
    );
    const next = screen.getByText("Sau");
    expect(next).toHaveAttribute("aria-disabled", "true");
    await user.click(next);
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("clamps a page beyond pageCount", () => {
    renderWithProviders(<ModernPagination page={999} pageSize={25} total={50} basePath="/x" />, {
      locale: "vi",
    });
    expect(screen.getByText(/Hiển thị/)).toHaveTextContent("Hiển thị 26–50 trên 50");
    expect(screen.getByText("2")).toHaveAttribute("aria-current", "page");
  });

  it("marks the current page with aria-current", () => {
    renderWithProviders(<ModernPagination page={2} pageSize={10} total={35} basePath="/x" />);
    expect(screen.getByText("2")).toHaveAttribute("aria-current", "page");
  });

  it("page links have descriptive accessible names", () => {
    renderWithProviders(<ModernPagination page={1} pageSize={10} total={30} basePath="/x" />, {
      locale: "en",
    });
    expect(screen.getByRole("link", { name: "Go to page 2" })).toBeInTheDocument();
    expect(screen.getByText("1")).toHaveAccessibleName("Page 1, current");
  });

  it("client mode page-size change calls onPageSizeChange", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    const onPageSizeChange = vi.fn();
    renderWithProviders(
      <ModernPagination
        page={1}
        pageSize={10}
        total={30}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        pageSizeOptions={[10, 20]}
      />,
    );
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: /20/ }));
    expect(onPageSizeChange).toHaveBeenCalledWith(20);
  });

  it("page-size select has an accessible name", () => {
    renderWithProviders(
      <ModernPagination
        page={1}
        pageSize={10}
        total={30}
        basePath="/x"
        pageSizeOptions={[10, 20]}
      />,
    );
    expect(screen.getByRole("combobox", { name: "Rows / page" })).toBeInTheDocument();
  });
});
