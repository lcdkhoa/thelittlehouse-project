import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernMarginRow from "./index";

describe("ModernMarginRow", () => {
  it("renders margin, content and action", () => {
    renderWithProviders(
      <ModernMarginRow margin="12/05" action={<button type="button">Open</button>}>
        <span>Order content</span>
      </ModernMarginRow>,
    );

    expect(screen.getByText("12/05")).toBeInTheDocument();
    expect(screen.getByText("Order content")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toBeInTheDocument();
  });

  it('renders as li when component="li"', () => {
    renderWithProviders(
      <ul>
        <ModernMarginRow component="li" margin="01">
          <span>List item body</span>
        </ModernMarginRow>
      </ul>,
    );

    const item = screen.getByRole("listitem");
    expect(item.tagName).toBe("LI");
    expect(screen.getByText("List item body")).toBeInTheDocument();
  });

  it("omits the action cell when no action", () => {
    const withAction = renderWithProviders(
      <ModernMarginRow margin="A" action={<button type="button">Action</button>}>
        <span>With action</span>
      </ModernMarginRow>,
    );

    expect(withAction.container.firstElementChild?.children.length).toBe(3);
    withAction.unmount();

    const withoutAction = renderWithProviders(
      <ModernMarginRow margin="B">
        <span>Without action</span>
      </ModernMarginRow>,
    );

    expect(withoutAction.container.firstElementChild?.children.length).toBe(2);
    expect(screen.queryByRole("button", { name: "Action" })).not.toBeInTheDocument();
  });
});
