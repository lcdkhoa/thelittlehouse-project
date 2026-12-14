import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernPageHeader from "./index";

/**
 * ModernPageHeader — one header anatomy. The key regression guard: the subtitle is a
 * quiet description line, NOT a boxed info alert (the old ModernAlert "?" banner
 * that cluttered every page).
 */

/**
 * `-webkit-line-clamp` là thuộc tính vendor — jsdom/cssstyle có thể bỏ nó khỏi
 * computed style, nên đọc thêm stylesheet emotion đã chèn vào document.
 */
function lineClampOf(el: Element): string {
  const computed = getComputedStyle(el).getPropertyValue("-webkit-line-clamp").trim();
  if (computed) return computed;
  const styleText = Array.from(document.querySelectorAll("style"))
    .map((node) => node.textContent ?? "")
    .join("\n");
  for (const cls of Array.from(el.classList)) {
    const escaped = cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const blocks = styleText.match(new RegExp(`\\.${escaped}[^{}]*\\{[^{}]*\\}`, "g"));
    const hit = blocks?.join("\n").match(/-webkit-line-clamp:\s*([^;]+);/);
    if (hit) return hit[1].trim();
  }
  return "";
}

describe("<ModernPageHeader />", () => {
  it("renders the title as the page h1", () => {
    renderWithProviders(<ModernPageHeader title="Gói & Tính năng" />);
    expect(screen.getByRole("heading", { level: 1, name: "Gói & Tính năng" })).toBeInTheDocument();
  });

  it("renders the subtitle as plain text, not an alert", () => {
    const subtitle = "Quản lý các gói đăng ký và giới hạn quyền lợi của từng gói.";
    renderWithProviders(<ModernPageHeader title="Gói & Tính năng" subtitle={subtitle} />);
    expect(screen.getByText(subtitle)).toBeInTheDocument();
    // The subtitle must not be wrapped in a role="alert" box anymore.
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders an eyebrow above the title when provided", () => {
    renderWithProviders(<ModernPageHeader eyebrow="Đăng ký & quyền lợi" title="Gói & Tính năng" />);
    expect(screen.getByText("Đăng ký & quyền lợi")).toBeInTheDocument();
  });

  // `icon` phải nằm CẠNH tiêu đề, không phải ở slot `action` sát mép phải — trên
  // shell rộng (catalog 1600px) slot ấy đẩy huy hiệu ra xa chữ nó thuộc về.
  it("renders the icon inline next to the title, keeping the h1 intact", () => {
    renderWithProviders(
      <ModernPageHeader title="Toán học" icon={<span data-testid="emblem">x</span>} />,
    );
    const heading = screen.getByRole("heading", { level: 1, name: "Toán học" });
    const emblem = screen.getByTestId("emblem");
    expect(heading).toBeInTheDocument();
    expect(emblem.parentElement?.parentElement).toBe(heading.parentElement);
  });

  it("stays on the no-icon layout when none is given", () => {
    renderWithProviders(<ModernPageHeader title="Toán học" />);
    expect(screen.queryByTestId("emblem")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Toán học" })).toBeInTheDocument();
  });

  it("renders the count right after the title, inside the h1", () => {
    renderWithProviders(<ModernPageHeader title="Khoá học" count={5} />);
    const heading = screen.getByRole("heading", { level: 1, name: /Khoá học/ });
    expect(heading.textContent).toContain("5");
    expect(heading.querySelector("span")?.textContent).toBe("5");
  });

  it("keeps the h1 to just the title when no count is given", () => {
    renderWithProviders(<ModernPageHeader title="Khoá học" />);
    const heading = screen.getByRole("heading", { level: 1, name: "Khoá học" });
    expect(heading.textContent).toBe("Khoá học");
  });

  it("aligns the action row to the end by default", () => {
    renderWithProviders(
      <ModernPageHeader title="Khoá học" action={<button type="button">Tạo</button>} />,
    );
    const row = screen.getByTestId("page-header-row");
    expect(getComputedStyle(row).alignItems).toBe("flex-end");
  });

  // §7: đầu trang phải là nhóm nút hành động CĂN ĐỈNH.
  it("aligns the action row to the top when actionAlign is start", () => {
    renderWithProviders(
      <ModernPageHeader
        title="Khoá học"
        action={<button type="button">Tạo</button>}
        actionAlign="start"
      />,
    );
    const row = screen.getByTestId("page-header-row");
    expect(getComputedStyle(row).alignItems).toBe("flex-start");
  });

  // ── chip tiêu đề · dòng meta · giới hạn dòng tiêu đề ───────────────────────

  it("renders titleAdornment inside the h1, right after the title text", () => {
    renderWithProviders(
      <ModernPageHeader
        title="Khoá học"
        titleAdornment={<span data-testid="chip">Bản nháp</span>}
      />,
    );
    const heading = screen.getByRole("heading", { level: 1 });
    const text = heading.textContent ?? "";
    expect(heading).toContainElement(screen.getByTestId("chip"));
    expect(text).toContain("Khoá học");
    expect(text.indexOf("Bản nháp")).toBeGreaterThan(text.indexOf("Khoá học"));
  });

  it("keeps the order title → count → adornment inside the h1", () => {
    renderWithProviders(
      <ModernPageHeader
        title="Khoá học"
        count={5}
        titleAdornment={<span data-testid="chip">Nháp</span>}
      />,
    );
    const heading = screen.getByRole("heading", { level: 1 });
    const text = heading.textContent ?? "";
    expect(text.indexOf("5")).toBeGreaterThan(text.indexOf("Khoá học"));
    expect(text.indexOf("Nháp")).toBeGreaterThan(text.indexOf("5"));
  });

  it("renders the meta line under the title block", () => {
    renderWithProviders(<ModernPageHeader title="Khoá học" meta={<span>meta</span>} />);
    const meta = screen.getByTestId("page-header-meta");
    const heading = screen.getByRole("heading", { level: 1 });
    expect(meta).toHaveTextContent("meta");
    expect(heading.compareDocumentPosition(meta) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("puts the subtitle before the meta line when both are given", () => {
    renderWithProviders(
      <ModernPageHeader title="Khoá học" subtitle="Mô tả ngắn" meta={<span>meta</span>} />,
    );
    const subtitle = screen.getByText("Mô tả ngắn");
    const meta = screen.getByTestId("page-header-meta");
    expect(subtitle.compareDocumentPosition(meta) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("clamps the title to titleMaxLines and keeps the full string in the title attr", () => {
    const title = "Một tiêu đề rất dài cần được cắt gọn lại sau hai dòng";
    renderWithProviders(<ModernPageHeader title={title} titleMaxLines={2} />);
    const heading = screen.getByRole("heading", { level: 1 });
    const clamped = heading.querySelector("span[title]") as HTMLElement | null;
    expect(clamped).not.toBeNull();
    expect(clamped).toHaveAttribute("title", title);
    expect(clamped?.textContent).toBe(title);
    expect(lineClampOf(clamped as HTMLElement)).toBe("2");
  });

  it("clamps only the words: the chip stays whole in a flex h1", () => {
    renderWithProviders(
      <ModernPageHeader
        title="Một tiêu đề rất dài"
        titleMaxLines={1}
        titleAdornment={<span data-testid="chip">Nháp</span>}
      />,
    );
    const heading = screen.getByRole("heading", { level: 1 });
    const chip = screen.getByTestId("chip");
    expect(heading).toContainElement(chip);
    const titleSpan = heading.querySelector("span[title]") as HTMLElement;
    expect(titleSpan).not.toContainElement(chip);
    expect(getComputedStyle(heading).display).toBe("flex");
    expect(getComputedStyle(heading).flexWrap).toBe("nowrap");
    expect(getComputedStyle(titleSpan).minWidth).toMatch(/^0(px)?$/);
  });

  it("leaves the DOM exactly as before when none of the new props is passed", () => {
    const { container } = renderWithProviders(<ModernPageHeader title="Khoá học" />);
    expect(screen.queryByTestId("page-header-meta")).toBeNull();
    expect(container.querySelector("span[title]")).toBeNull();
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("Khoá học");
    expect(getComputedStyle(heading).display).not.toBe("flex");
  });
});
