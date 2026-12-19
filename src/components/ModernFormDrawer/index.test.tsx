import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernFormDrawer, { DrawerSection } from "./index";

/**
 * ModernFormDrawer — the shared right-side authoring drawer. Renders into a MUI
 * portal (query document/screen). We assert open/closed visibility, the close
 * affordance, and the optional footer region.
 */
describe("<ModernFormDrawer />", () => {
  it("renders nothing visible when closed", () => {
    renderWithProviders(
      <ModernFormDrawer open={false} onClose={vi.fn()} title="Edit course">
        <div>Body content</div>
      </ModernFormDrawer>,
    );
    expect(screen.queryByText("Body content")).not.toBeInTheDocument();
  });

  it("shows the title + body when open", () => {
    renderWithProviders(
      <ModernFormDrawer open onClose={vi.fn()} title="Edit course">
        <div>Body content</div>
      </ModernFormDrawer>,
    );
    expect(screen.getByText("Edit course")).toBeInTheDocument();
    expect(screen.getByText("Body content")).toBeInTheDocument();
  });

  it("calls onClose from the header close button", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(
      <ModernFormDrawer open onClose={onClose} title="Edit course">
        <div>Body content</div>
      </ModernFormDrawer>,
    );
    // The header close is the only icon button in the drawer chrome.
    const buttons = screen.getAllByRole("button");
    await user.click(buttons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders the footer region only when a footer is provided", () => {
    const { rerender } = renderWithProviders(
      <ModernFormDrawer open onClose={vi.fn()} title="T" footer={<button>Save</button>}>
        <div>Body</div>
      </ModernFormDrawer>,
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();

    rerender(
      <ModernFormDrawer open onClose={vi.fn()} title="T">
        <div>Body</div>
      </ModernFormDrawer>,
    );
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("exposes an accessible close button in Vietnamese and names the dialog from its title", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(
      <ModernFormDrawer open onClose={onClose} title="Chỉnh sửa khoá học">
        <div>Body content</div>
      </ModernFormDrawer>,
      { locale: "vi" },
    );

    expect(screen.getByRole("dialog", { name: "Chỉnh sửa khoá học" })).toBeInTheDocument();
    const closeBtn = screen.getByRole("button", { name: "Đóng" });
    await user.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("names the dialog when title is a ReactNode", () => {
    renderWithProviders(
      <ModernFormDrawer
        open
        onClose={vi.fn()}
        title={
          <span>
            Khoá học <strong>Mới</strong>
          </span>
        }
      >
        <div>Body content</div>
      </ModernFormDrawer>,
      { locale: "vi" },
    );

    expect(screen.getByRole("dialog", { name: "Khoá học Mới" })).toBeInTheDocument();
  });
});

/**
 * `FieldLabel` bị XOÁ ở Đ-7 (D-384) cùng 3 test của nó. Nó dựng một
 * `Typography` trần nên nhìn như nhãn mà không nối với ô nào — đó là toàn bộ lý
 * do của Đ-7. Nhãn trường giờ đi qua `ModernTextField labelPlacement="above"`
 * (input) hoặc `ModernField` (nhóm), và cả hai đều có test liên kết thật.
 */
describe("DrawerSection", () => {
  it("shows its title + children", () => {
    renderWithProviders(
      <DrawerSection title="Basics">
        <div>inner field</div>
      </DrawerSection>,
    );
    expect(screen.getByText("Basics")).toBeInTheDocument();
    expect(screen.getByText("inner field")).toBeInTheDocument();
  });

  it("[cầu chì] uses :not(:first-of-type) instead of :first-child for Emotion SSR safety", () => {
    const { container } = renderWithProviders(
      <div>
        <DrawerSection title="First">
          <div>one</div>
        </DrawerSection>
        <DrawerSection title="Second">
          <div>two</div>
        </DrawerSection>
      </div>,
    );
    const secondSection = screen.getByText("Second").closest("div");
    expect(secondSection).not.toBeNull();
    const matchingRules: string[] = [];
    for (const sheet of Array.from(container.ownerDocument.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) {
        if ("selectorText" in rule && typeof rule.selectorText === "string") {
          const r = rule as CSSStyleRule;
          try {
            if (secondSection!.matches(r.selectorText)) matchingRules.push(r.cssText);
          } catch {
            // ignore pseudo/non-matching selectors
          }
        }
      }
    }
    const drawerSectionCss = matchingRules.join("\n");
    expect(drawerSectionCss).toContain(":not(:first-of-type)");
    expect(drawerSectionCss).not.toContain(":first-child");
  });
});
