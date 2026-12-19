import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernSnackbar from "./index";

describe("<ModernSnackbar />", () => {
  it("renders the message when open and hides close button by default", () => {
    renderWithProviders(<ModernSnackbar open message="Saved" onClose={vi.fn()} />);
    expect(screen.getByText("Saved")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("announces the close button as 'Close' in English and calls onClose", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(<ModernSnackbar open message="Saved" onClose={onClose} showClose />, {
      locale: "en",
    });

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("announces the close button as 'Đóng' in Vietnamese and calls onClose", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(<ModernSnackbar open message="Đã lưu" onClose={onClose} showClose />, {
      locale: "vi",
    });

    await user.click(screen.getByRole("button", { name: "Đóng" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
