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
});
