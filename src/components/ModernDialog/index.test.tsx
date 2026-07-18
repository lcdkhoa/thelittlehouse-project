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
    expect(screen.queryByRole("button", { name: "close" })).not.toBeInTheDocument();

    rerender(
      <ModernDialog open onClose={onClose} title="T" showClose>
        <div>body</div>
      </ModernDialog>,
    );
    await user.click(screen.getByRole("button", { name: "close" }));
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
});
