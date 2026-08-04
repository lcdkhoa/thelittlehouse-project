import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernField from "./index";

/**
 * ModernField — wrapper for non-input controls (chip groups, toggles, dropzones)
 * so they can show label + required mark + error helper text without teaching
 * those primitives about form errors.
 */

describe("<ModernField />", () => {
  it("renders the label, required mark, and children", () => {
    renderWithProviders(
      <ModernField id="plans" label="Applies to plans" required>
        <button type="button">chip</button>
      </ModernField>,
    );
    expect(screen.getByText(/Applies to plans/)).toBeInTheDocument();
    expect(screen.getByText("*")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "chip" })).toBeInTheDocument();
  });

  it("shows helper text as a hint when there is no error", () => {
    renderWithProviders(
      <ModernField id="plans" label="Plans" helperText="Leave empty for all">
        <span>kids</span>
      </ModernField>,
    );
    expect(screen.getByText("Leave empty for all")).toBeInTheDocument();
  });

  it("marks the helper as an error and wires aria-describedby when id + error are set", () => {
    renderWithProviders(
      <ModernField id="plans" label="Plans" error helperText="Pick at least one plan">
        <span>kids</span>
      </ModernField>,
    );
    const helper = screen.getByText("Pick at least one plan");
    expect(helper).toHaveAttribute("id", "plans-helper-text");
    const group = document.getElementById("plans");
    expect(group).toHaveAttribute("aria-describedby", "plans-helper-text");
    expect(group).toHaveAttribute("aria-invalid", "true");
  });

  it("does not invent aria-describedby when there is no id (matches MUI TextField rule)", () => {
    renderWithProviders(
      <ModernField label="Plans" error helperText="Pick at least one">
        <span>kids</span>
      </ModernField>,
    );
    expect(screen.getByText("Pick at least one")).not.toHaveAttribute("id");
  });
});
