import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernPagination from "./index";

const push = vi.fn();
vi.mock("next/navigation", async (orig) => {
  const actual = (await orig()) as Record<string, unknown>;
  return { ...actual, useRouter: () => ({ push }) };
});

/**
 * ModernPagination — the shared URL-driven pager. Each page is a real <Link>; the
 * page-size dropdown navigates via the router. We assert the hrefs the user can
 * click (canonical-URL rules) and the caption they read, per branch.
 */
describe("<ModernPagination />", () => {
  it("renders nothing when there are zero items", () => {
    const { container } = renderWithProviders(
      <ModernPagination page={1} pageSize={10} total={0} basePath="/x" />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the x–y / z caption", () => {
    renderWithProviders(
      <ModernPagination page={2} pageSize={10} total={35} basePath="/teach/students" />,
    );
    // page 2 of size 10 over 35 → items 11–20 of 35
    expect(screen.getByText("11–20 / 35")).toBeInTheDocument();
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
    renderWithProviders(
      <ModernPagination page={1} pageSize={10} total={5} basePath="/x" />,
    );
    expect(screen.getByText("1–5 / 5")).toBeInTheDocument();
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
    await user.click(await screen.findByRole("option", { name: "50" }));
    // Changing size navigates to page 1 with the new size param.
    expect(push).toHaveBeenCalledWith("/admin/users?pageSize=50");
  });

  it("omits the size dropdown when only one option is given", () => {
    renderWithProviders(
      <ModernPagination
        page={1}
        pageSize={10}
        total={30}
        basePath="/x"
        pageSizeOptions={[10]}
      />,
    );
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("hides the caption when hideLabel is set", () => {
    renderWithProviders(
      <ModernPagination page={1} pageSize={10} total={30} basePath="/x" hideLabel />,
    );
    expect(screen.queryByText("1–10 / 30")).not.toBeInTheDocument();
  });
});
