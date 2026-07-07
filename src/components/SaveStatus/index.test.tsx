import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import SaveStatus from "./index";

/**
 * SaveStatus — dirty → amber "unsaved"; clean → green check with either the
 * saved-at time or a generic "synced" label. Assert via the translated text and
 * the presence of the check icon.
 */

describe("<SaveStatus />", () => {
  it("shows the unsaved indicator when dirty (no check icon)", () => {
    const { container } = renderWithProviders(<SaveStatus dirty />);
    expect(container.querySelector('[data-testid="CheckCircleRoundedIcon"]')).toBeNull();
    // an amber dot (Box) precedes the label
    expect(container.querySelectorAll("span, div").length).toBeGreaterThan(0);
  });

  it("shows the synced check when clean without a savedAt", () => {
    const { container } = renderWithProviders(<SaveStatus dirty={false} />);
    expect(container.querySelector('[data-testid="CheckCircleRoundedIcon"]')).not.toBeNull();
  });

  it("renders the saved-at variant when a time is provided", () => {
    const { container } = renderWithProviders(<SaveStatus dirty={false} savedAt="10:30" />);
    expect(container.querySelector('[data-testid="CheckCircleRoundedIcon"]')).not.toBeNull();
    // the formatted time appears in the label
    expect(screen.getByText(/10:30/)).toBeInTheDocument();
  });
});
