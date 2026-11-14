import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import PageHeader from "./index";

/**
 * PageHeader — one header anatomy. The key regression guard: the subtitle is a
 * quiet description line, NOT a boxed info alert (the old ModernAlert "?" banner
 * that cluttered every page).
 */

describe("<PageHeader />", () => {
  it("renders the title as the page h1", () => {
    renderWithProviders(<PageHeader title="Gói & Tính năng" />);
    expect(screen.getByRole("heading", { level: 1, name: "Gói & Tính năng" })).toBeInTheDocument();
  });

  it("renders the subtitle as plain text, not an alert", () => {
    const subtitle = "Quản lý các gói đăng ký và giới hạn quyền lợi của từng gói.";
    renderWithProviders(<PageHeader title="Gói & Tính năng" subtitle={subtitle} />);
    expect(screen.getByText(subtitle)).toBeInTheDocument();
    // The subtitle must not be wrapped in a role="alert" box anymore.
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders an eyebrow above the title when provided", () => {
    renderWithProviders(<PageHeader eyebrow="Đăng ký & quyền lợi" title="Gói & Tính năng" />);
    expect(screen.getByText("Đăng ký & quyền lợi")).toBeInTheDocument();
  });

  // `icon` phải nằm CẠNH tiêu đề, không phải ở slot `action` sát mép phải — trên
  // shell rộng (catalog 1600px) slot ấy đẩy huy hiệu ra xa chữ nó thuộc về.
  it("renders the icon inline next to the title, keeping the h1 intact", () => {
    renderWithProviders(<PageHeader title="Toán học" icon={<span data-testid="emblem">x</span>} />);
    const heading = screen.getByRole("heading", { level: 1, name: "Toán học" });
    const emblem = screen.getByTestId("emblem");
    expect(heading).toBeInTheDocument();
    expect(emblem.parentElement?.parentElement).toBe(heading.parentElement);
  });

  it("stays on the no-icon layout when none is given", () => {
    renderWithProviders(<PageHeader title="Toán học" />);
    expect(screen.queryByTestId("emblem")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Toán học" })).toBeInTheDocument();
  });

  it("renders the count right after the title, inside the h1", () => {
    renderWithProviders(<PageHeader title="Khoá học" count={5} />);
    const heading = screen.getByRole("heading", { level: 1, name: /Khoá học/ });
    expect(heading.textContent).toContain("5");
    expect(heading.querySelector("span")?.textContent).toBe("5");
  });

  it("keeps the h1 to just the title when no count is given", () => {
    renderWithProviders(<PageHeader title="Khoá học" />);
    const heading = screen.getByRole("heading", { level: 1, name: "Khoá học" });
    expect(heading.textContent).toBe("Khoá học");
  });

  it("aligns the action row to the end by default", () => {
    renderWithProviders(
      <PageHeader title="Khoá học" action={<button type="button">Tạo</button>} />,
    );
    const row = screen.getByTestId("page-header-row");
    expect(getComputedStyle(row).alignItems).toBe("flex-end");
  });

  // §7: đầu trang phải là nhóm nút hành động CĂN ĐỈNH.
  it("aligns the action row to the top when actionAlign is start", () => {
    renderWithProviders(
      <PageHeader
        title="Khoá học"
        action={<button type="button">Tạo</button>}
        actionAlign="start"
      />,
    );
    const row = screen.getByTestId("page-header-row");
    expect(getComputedStyle(row).alignItems).toBe("flex-start");
  });
});
