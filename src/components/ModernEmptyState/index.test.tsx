import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernEmptyState from "./index";

/**
 * ModernEmptyState — shared "nothing here yet" card. Optional title + action are
 * conditionally rendered.
 */

describe("<ModernEmptyState />", () => {
  it("renders the description and icon", () => {
    renderWithProviders(
      <ModernEmptyState icon={<span data-testid="ic">◦</span>} description="No courses yet" />,
    );
    expect(screen.getByText("No courses yet")).toBeInTheDocument();
    expect(screen.getByTestId("ic")).toBeInTheDocument();
  });

  it("omits the title and action when not provided", () => {
    renderWithProviders(
      <ModernEmptyState icon={<span>◦</span>} description="Empty" />,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("renders the title and action when provided", () => {
    renderWithProviders(
      <ModernEmptyState
        icon={<span>◦</span>}
        title="Nothing here"
        description="Empty"
        action={<button type="button">Do it</button>}
      />,
    );
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Do it" })).toBeInTheDocument();
  });
});
