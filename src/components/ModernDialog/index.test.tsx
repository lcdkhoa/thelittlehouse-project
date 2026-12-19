import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernDialog from "./index";

/**
 * ModernDialog — shared three-region dialog (portal-rendered). Branches: open vs
 * closed, the optional header close button (default hidden), and the optional
 * footer region.
 */
describe("<ModernDialog />", () => {
  it("renders nothing when closed", () => {
    renderWithProviders(
      <ModernDialog open={false} onClose={vi.fn()} title="Delete post">
        <div>body</div>
      </ModernDialog>,
    );
    expect(screen.queryByText("Delete post")).not.toBeInTheDocument();
  });

  it("shows the title + body when open", () => {
    renderWithProviders(
      <ModernDialog open onClose={vi.fn()} title="Delete post">
        <div>Are you sure?</div>
      </ModernDialog>,
    );
    expect(screen.getByText("Delete post")).toBeInTheDocument();
    expect(screen.getByText("Are you sure?")).toBeInTheDocument();
  });

  it("hides the header close button by default and shows it with showClose", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = renderWithProviders(
      <ModernDialog open onClose={onClose} title="T">
        <div>body</div>
      </ModernDialog>,
    );
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();

    rerender(
      <ModernDialog open onClose={onClose} title="T" showClose>
        <div>body</div>
      </ModernDialog>,
    );
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders the footer region only when a footer is provided", () => {
    const { rerender } = renderWithProviders(
      <ModernDialog open onClose={vi.fn()} title="T" footer={<button>OK</button>}>
        <div>body</div>
      </ModernDialog>,
    );
    expect(screen.getByRole("button", { name: "OK" })).toBeInTheDocument();

    rerender(
      <ModernDialog open onClose={vi.fn()} title="T">
        <div>body</div>
      </ModernDialog>,
    );
    expect(screen.queryByRole("button", { name: "OK" })).not.toBeInTheDocument();
  });

  it("applies custom width and height on the dialog paper when provided", () => {
    renderWithProviders(
      <ModernDialog open onClose={vi.fn()} title="Wide" width={780} height={640}>
        <div>body</div>
      </ModernDialog>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toMatch(/MuiDialog-paperWidthFalse/);
    expect(dialog.className).not.toMatch(/MuiDialog-paperFullWidth/);
  });

  it("switches to fullScreen when fullScreenBelow matches", () => {
    const origMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    try {
      renderWithProviders(
        <ModernDialog
          open
          onClose={vi.fn()}
          title="FS"
          width={780}
          height={640}
          fullScreenBelow="sm"
        >
          <div>body</div>
        </ModernDialog>,
      );
      const dialog = screen.getByRole("dialog");
      expect(dialog.className).toMatch(/MuiDialog-paperFullScreen/);
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });

  it("names the dialog from its title and localizes the close button", () => {
    renderWithProviders(
      <ModernDialog open onClose={vi.fn()} title="Xoá bài viết" showClose>
        <div>body</div>
      </ModernDialog>,
      { locale: "vi" },
    );

    expect(screen.getByRole("dialog", { name: "Xoá bài viết" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Đóng" })).toBeInTheDocument();
  });

  it("names the dialog when title is a ReactNode", () => {
    renderWithProviders(
      <ModernDialog
        open
        onClose={vi.fn()}
        title={
          <span>
            First <strong>Dialog</strong>
          </span>
        }
      >
        <div>first</div>
      </ModernDialog>,
    );

    expect(screen.getByRole("dialog", { name: "First Dialog" })).toBeInTheDocument();
  });

  it("uses distinct aria-labelledby ids when two dialogs are open", () => {
    renderWithProviders(
      <>
        <ModernDialog open onClose={vi.fn()} title="First Dialog">
          <div>first</div>
        </ModernDialog>
        <ModernDialog open onClose={vi.fn()} title="Second Dialog">
          <div>second</div>
        </ModernDialog>
      </>,
    );

    const top = screen.getByRole("dialog", { name: "Second Dialog" });
    const under = screen.getByRole("dialog", { hidden: true, name: "First Dialog" });
    expect(top.getAttribute("aria-labelledby")).toBeTruthy();
    expect(under.getAttribute("aria-labelledby")).toBeTruthy();
    expect(top.getAttribute("aria-labelledby")).not.toBe(under.getAttribute("aria-labelledby"));
  });
});
