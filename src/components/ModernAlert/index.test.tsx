import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernAlert from "./index";

/**
 * ModernAlert — inline status message. Behavior forks on severity (icon/accent)
 * and on whether a close affordance is wired.
 */
describe("<ModernAlert />", () => {
  it("renders its children inside an alert region (default info severity)", () => {
    renderWithProviders(<ModernAlert>Heads up</ModernAlert>);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Heads up");
  });

  it("renders across every severity without error", () => {
    for (const severity of ["success", "error", "warning", "info"] as const) {
      const { unmount } = renderWithProviders(
        <ModernAlert severity={severity}>msg-{severity}</ModernAlert>,
      );
      expect(screen.getByRole("alert")).toHaveTextContent(`msg-${severity}`);
      unmount();
    }
  });

  // `hideIcon` tồn tại vì RoleSwitchModal cần đúng cái hộp cảnh báo này nhưng
  // KHÔNG cần icon (dialog đã có icon cảnh báo ở tiêu đề). Trước khi có prop này
  // nó tự vẽ lại nguyên công thức màu của ModernAlert — đúng thứ luật reuse cấm.
  it("drops the leading icon when hideIcon is set, keeps it otherwise", () => {
    const { rerender } = renderWithProviders(<ModernAlert severity="warning">msg</ModernAlert>);
    expect(screen.getByRole("alert").querySelector("svg")).not.toBeNull();

    rerender(
      <ModernAlert severity="warning" hideIcon>
        msg
      </ModernAlert>,
    );
    expect(screen.getByRole("alert").querySelector("svg")).toBeNull();
  });

  it("still renders the close button when the icon is hidden", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(
      <ModernAlert hideIcon onClose={onClose}>
        msg
      </ModernAlert>,
    );

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows a close button that fires onClose only when provided", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = renderWithProviders(<ModernAlert onClose={onClose}>closable</ModernAlert>);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(<ModernAlert>not closable</ModernAlert>);
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
  });

  it("localizes the close button label in Vietnamese", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(<ModernAlert onClose={onClose}>có thể đóng</ModernAlert>, { locale: "vi" });

    await user.click(screen.getByRole("button", { name: "Đóng" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
