import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernUpgradeModal from "./index";

/**
 * ModernUpgradeModal — the global upgrade prompt. useRouter is mocked globally
 * (test/setup.ts). We assert the open/closed state and the footer actions.
 */

const requiredPlan = { key: "ultra", name: "Ultra" };

describe("<ModernUpgradeModal />", () => {
  it("renders nothing visible when closed", () => {
    renderWithProviders(
      <ModernUpgradeModal
        open={false}
        feature="quiz_media"
        requiredPlan={requiredPlan}
        onClose={() => {}}
      />,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders the dialog with actions when open", () => {
    renderWithProviders(
      <ModernUpgradeModal
        open
        feature="quiz_media"
        requiredPlan={requiredPlan}
        onClose={() => {}}
      />,
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Upgrade to unlock" })).toBeInTheDocument();
    // two footer buttons (cancel + view plans)
    expect(screen.getAllByRole("button").length).toBeGreaterThanOrEqual(2);
  });

  it("calls onClose from the cancel action", async () => {
    const onClose = vi.fn();
    renderWithProviders(
      <ModernUpgradeModal
        open
        feature="quiz_media"
        requiredPlan={requiredPlan}
        onClose={onClose}
      />,
    );
    const buttons = screen.getAllByRole("button");
    await userEvent.click(buttons[buttons.length - 2]); // cancel is the first footer button
    expect(onClose).toHaveBeenCalled();
  });

  it("navigates (via onClose then router.push) from view plans", async () => {
    const onClose = vi.fn();
    renderWithProviders(
      <ModernUpgradeModal
        open
        feature="quiz_media"
        requiredPlan={requiredPlan}
        onClose={onClose}
      />,
    );
    const buttons = screen.getAllByRole("button");
    await userEvent.click(buttons[buttons.length - 1]); // view plans
    expect(onClose).toHaveBeenCalled();
  });
});
