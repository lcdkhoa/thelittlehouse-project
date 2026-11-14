import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import MarginRow from "./index";

describe("MarginRow", () => {
  it("renders margin, content and action", () => {
    renderWithProviders(
      <MarginRow margin="12/05" action={<button type="button">Open</button>}>
        <span>Order content</span>
      </MarginRow>,
    );

    expect(screen.getByText("12/05")).toBeInTheDocument();
    expect(screen.getByText("Order content")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toBeInTheDocument();
  });

  it('renders as li when component="li"', () => {
    renderWithProviders(
      <ul>
        <MarginRow component="li" margin="01">
          <span>List item body</span>
        </MarginRow>
      </ul>,
    );

    const item = screen.getByRole("listitem");
    expect(item.tagName).toBe("LI");
    expect(screen.getByText("List item body")).toBeInTheDocument();
  });

  it("omits the action cell when no action", () => {
    const withAction = renderWithProviders(
      <MarginRow margin="A" action={<button type="button">Action</button>}>
        <span>With action</span>
      </MarginRow>,
    );

    expect(withAction.container.firstElementChild?.children.length).toBe(3);
    withAction.unmount();

    const withoutAction = renderWithProviders(
      <MarginRow margin="B">
        <span>Without action</span>
      </MarginRow>,
    );

    expect(withoutAction.container.firstElementChild?.children.length).toBe(2);
    expect(screen.queryByRole("button", { name: "Action" })).not.toBeInTheDocument();
  });
});
