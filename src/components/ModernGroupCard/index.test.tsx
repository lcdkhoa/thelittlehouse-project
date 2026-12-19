import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernGroupCard from "./index";

/**
 * ModernGroupCard — a labelled config group. The one branch worth pinning is the
 * optional `hint` node beside the eyebrow label.
 */
describe("<ModernGroupCard />", () => {
  it("shows the label + children", () => {
    renderWithProviders(
      <ModernGroupCard label="Appearance">
        <div>controls</div>
      </ModernGroupCard>,
    );
    expect(screen.getByText("Appearance")).toBeInTheDocument();
    expect(screen.getByText("controls")).toBeInTheDocument();
  });

  it("renders the hint node beside the label when provided", () => {
    renderWithProviders(
      <ModernGroupCard label="Appearance" hint={<span>why?</span>}>
        <div>controls</div>
      </ModernGroupCard>,
    );
    expect(screen.getByText("why?")).toBeInTheDocument();
  });
});
