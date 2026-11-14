import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import TimeMargin from "./TimeMargin";

describe("TimeMargin", () => {
  it("TimeMargin shows a dash for null", () => {
    renderWithProviders(<TimeMargin at={null} />);

    expect(screen.getByText("—").textContent).toBe("—");
  });
});
