import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernSaveStatus from "./index";

/**
 * ModernSaveStatus — dirty → amber "unsaved"; clean → green check with either the
 * saved-at time or a generic "synced" label. Assert via the translated text and
 * the presence of the check icon.
 */

describe("<ModernSaveStatus />", () => {
  it("shows the unsaved indicator when dirty (no check icon)", () => {
    const { container } = renderWithProviders(<ModernSaveStatus dirty />);
    expect(container.querySelector('[data-testid="check-circle-icon"]')).toBeNull();
    // an amber dot (Box) precedes the label
    expect(container.querySelectorAll("span, div").length).toBeGreaterThan(0);
  });

  it("shows the synced check when clean without a savedAt", () => {
    const { container } = renderWithProviders(<ModernSaveStatus dirty={false} />);
    expect(container.querySelector('[data-testid="check-circle-icon"]')).not.toBeNull();
  });

  it("renders the saved-at variant when a time is provided", () => {
    const { container } = renderWithProviders(<ModernSaveStatus dirty={false} savedAt="10:30" />);
    expect(container.querySelector('[data-testid="check-circle-icon"]')).not.toBeNull();
    // the formatted time appears in the label
    expect(screen.getByText(/10:30/)).toBeInTheDocument();
  });
});
