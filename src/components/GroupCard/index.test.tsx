import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import GroupCard from "./index";

/**
 * GroupCard — a labelled config group. The one branch worth pinning is the
 * optional `hint` node beside the eyebrow label.
 */
describe("<GroupCard />", () => {
  it("shows the label + children", () => {
    renderWithProviders(
      <GroupCard label="Appearance">
        <div>controls</div>
      </GroupCard>,
    );
    expect(screen.getByText("Appearance")).toBeInTheDocument();
    expect(screen.getByText("controls")).toBeInTheDocument();
  });

  it("renders the hint node beside the label when provided", () => {
    renderWithProviders(
      <GroupCard label="Appearance" hint={<span>why?</span>}>
        <div>controls</div>
      </GroupCard>,
    );
    expect(screen.getByText("why?")).toBeInTheDocument();
  });
});
