import { describe, expect, it } from "vitest";
import { Button, ThemeProvider } from "@mui/material";
import type { ReactElement } from "react";
import { renderWithProviders, screen } from "../../../test/render";
import { createThemeSkin } from "@/styles/theme";
import ModernAppPage from "./index";

const theme = createThemeSkin("nha-nho");

function renderPage(ui: ReactElement) {
  return renderWithProviders(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);
}

/**
 * CSS khai báo cho một phần tử: gom mọi rule emotion khớp class của nó.
 * jsdom không tính được `calc(100dvh - var(--lh-topbar-h))` nên chiều cao của
 * workbench phải soi thẳng vào stylesheet — bỏ luật height là test này đỏ.
 */
function cssFor(el: Element): string {
  const styleText = Array.from(document.querySelectorAll("style"))
    .map((node) => node.textContent ?? "")
    .join("\n");
  return Array.from(el.classList)
    .map((cls) => {
      const escaped = cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const blocks = styleText.match(new RegExp(`\\.${escaped}[^{}]*\\{[^{}]*\\}`, "g"));
      return blocks ? blocks.join("\n") : "";
    })
    .join("\n");
}

describe("<ModernAppPage />", () => {
  it("renders the list variant: one main column, header, count, description and actions", () => {
    const { container } = renderPage(
      <ModernAppPage
        title="Khoá học"
        description="Toàn bộ khoá học của bạn."
        count={112}
        actions={<button type="button">Tạo</button>}
      >
        <p>Nội dung</p>
      </ModernAppPage>,
    );

    const mains = container.querySelectorAll("main");
    expect(mains).toHaveLength(1);
    const main = mains[0] as HTMLElement;
    expect(main).toHaveAttribute("data-app-page", "list");
    expect(getComputedStyle(main).maxWidth).toBe("1440px");
    expect(screen.getByRole("heading", { level: 1, name: /Khoá học/ })).toBeInTheDocument();
    expect(screen.getByText("Toàn bộ khoá học của bạn.")).toBeInTheDocument();
    expect(screen.getByText("112")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tạo" })).toBeInTheDocument();
    expect(screen.getByText("Nội dung")).toBeInTheDocument();
  });

  it("groups header actions in one flexible row instead of shrinking every button", () => {
    renderPage(
      <ModernAppPage
        title="Khoá học"
        actions={
          <>
            <Button startIcon={<span />}>
              <span className="lh-admin-btn-label">Tạo</span>
            </Button>
            <Button>Khác</Button>
          </>
        }
      >
        <p>Nội dung</p>
      </ModernAppPage>,
    );

    const primary = screen.getByRole("button", { name: "Tạo" });
    const secondary = screen.getByRole("button", { name: "Khác" });
    expect(primary).toBeInTheDocument();
    expect(secondary).toBeInTheDocument();

    // Chỉ nút admin (có `.lh-admin-btn-label` co được) mới bị thu gọn dưới `sm`;
    // nút thường của trang giáo viên/học sinh giữ nguyên. Ở đây chỉ khẳng định
    // chúng nằm chung một hàng flex — jsdom không đánh giá media query.
    const row = primary.parentElement as HTMLElement;
    expect(row).toBe(secondary.parentElement);
    expect(getComputedStyle(row).display).toBe("flex");
  });

  it("never renders a breadcrumb nav on its own", () => {
    const { container } = renderPage(
      <ModernAppPage title="Khoá học" description="Mô tả">
        <p>Nội dung</p>
      </ModernAppPage>,
    );
    expect(container.querySelector('nav[aria-label="breadcrumb"]')).toBeNull();
  });

  it("skips the header entirely when no title is given", () => {
    const { container } = renderPage(
      <ModernAppPage>
        <p>Chỉ có thân</p>
      </ModernAppPage>,
    );
    expect(container.querySelector("h1")).toBeNull();
    expect(screen.getByText("Chỉ có thân")).toBeInTheDocument();
  });

  it("keeps the form body to the reading measure, left-aligned, inside a wide root", () => {
    const { container } = renderPage(
      <ModernAppPage variant="form" title="Sửa khoá học">
        <p>Biểu mẫu</p>
      </ModernAppPage>,
    );
    expect(screen.getByRole("heading", { level: 1, name: /Sửa khoá học/ })).toBeInTheDocument();
    const main = container.querySelector("main") as HTMLElement;
    expect(getComputedStyle(main).maxWidth).toBe("1440px");
    const body = screen.getByTestId("app-page-body");
    expect(getComputedStyle(body).maxWidth).toBe("720px");
    expect(getComputedStyle(body).marginLeft).not.toBe("auto");
  });

  it("drops the header in the workbench variant and owns its full height", () => {
    const { container } = renderPage(
      <ModernAppPage
        variant="workbench"
        title="Bảng làm việc"
        description="Bị bỏ qua"
        count={3}
        actions={<button type="button">X</button>}
      >
        <div>Workbench</div>
      </ModernAppPage>,
    );
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    const main = container.querySelector("main") as HTMLElement;
    expect(main).toHaveAttribute("data-app-page", "workbench");
    expect(screen.queryByRole("button", { name: "X" })).toBeNull();
    expect(cssFor(main)).toMatch(/height:\s*calc\(\s*100dvh\s*-\s*var\(--lh-topbar-h\)\s*\)/);
  });

  it("places the toolbar between the header and the body", () => {
    const { container } = renderPage(
      <ModernAppPage title="Khoá học" toolbar={<div>Tìm kiếm</div>}>
        <p>Thân</p>
      </ModernAppPage>,
    );
    const main = container.querySelector("main") as HTMLElement;
    const header = main.querySelector("header") as HTMLElement;
    const toolbar = screen.getByTestId("app-page-toolbar");
    const body = screen.getByTestId("app-page-body");
    expect(header.compareDocumentPosition(toolbar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toolbar.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // Ba prop đầu trang mới phải đi qua ModernAppPage tới DOM — chỉ ở list/form.
  it("forwards the title chip, the meta line and the clamp to the header", () => {
    renderPage(
      <ModernAppPage
        title="Khoá học"
        titleAdornment={<span data-testid="chip">Bản nháp</span>}
        meta={<span>meta</span>}
        titleMaxLines={2}
      >
        <p>Nội dung</p>
      </ModernAppPage>,
    );

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toContainElement(screen.getByTestId("chip"));
    expect(screen.getByTestId("page-header-meta")).toHaveTextContent("meta");
    const clamped = heading.querySelector("span[title]") as HTMLElement | null;
    expect(clamped).not.toBeNull();
    expect(clamped).toHaveAttribute("title", "Khoá học");
  });

  it("ignores the title chip, the meta line and the clamp in the workbench variant", () => {
    const { container } = renderPage(
      <ModernAppPage
        variant="workbench"
        title="Bảng làm việc"
        titleAdornment={<span data-testid="chip">Bản nháp</span>}
        meta={<span>meta</span>}
        titleMaxLines={2}
      >
        <div>Workbench</div>
      </ModernAppPage>,
    );

    expect(container.querySelector("h1")).toBeNull();
    expect(screen.queryByTestId("chip")).toBeNull();
    expect(screen.queryByTestId("page-header-meta")).toBeNull();
    expect(container.querySelector("span[title]")).toBeNull();
  });
});
