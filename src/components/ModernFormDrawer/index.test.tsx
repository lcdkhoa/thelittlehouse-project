import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernFormDrawer, { DrawerSection, FieldLabel } from "./index";

/**
 * ModernFormDrawer — the shared right-side authoring drawer. Renders into a MUI
 * portal (query document/screen). We assert open/closed visibility, the close
 * affordance, and the optional footer region.
 */
describe("<ModernFormDrawer />", () => {
  it("renders nothing visible when closed", () => {
    renderWithProviders(
      <ModernFormDrawer open={false} onClose={vi.fn()} title="Edit course">
        <div>Body content</div>
      </ModernFormDrawer>,
    );
    expect(screen.queryByText("Body content")).not.toBeInTheDocument();
  });

  it("shows the title + body when open", () => {
    renderWithProviders(
      <ModernFormDrawer open onClose={vi.fn()} title="Edit course">
        <div>Body content</div>
      </ModernFormDrawer>,
    );
    expect(screen.getByText("Edit course")).toBeInTheDocument();
    expect(screen.getByText("Body content")).toBeInTheDocument();
  });

  it("calls onClose from the header close button", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(
      <ModernFormDrawer open onClose={onClose} title="Edit course">
        <div>Body content</div>
      </ModernFormDrawer>,
    );
    // The header close is the only icon button in the drawer chrome.
    const buttons = screen.getAllByRole("button");
    await user.click(buttons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders the footer region only when a footer is provided", () => {
    const { rerender } = renderWithProviders(
      <ModernFormDrawer open onClose={vi.fn()} title="T" footer={<button>Save</button>}>
        <div>Body</div>
      </ModernFormDrawer>,
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();

    rerender(
      <ModernFormDrawer open onClose={vi.fn()} title="T">
        <div>Body</div>
      </ModernFormDrawer>,
    );
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });
});

describe("DrawerSection / FieldLabel", () => {
  it("DrawerSection shows its title + children", () => {
    renderWithProviders(
      <DrawerSection title="Basics">
        <div>inner field</div>
      </DrawerSection>,
    );
    expect(screen.getByText("Basics")).toBeInTheDocument();
    expect(screen.getByText("inner field")).toBeInTheDocument();
  });

  it("FieldLabel marks a required field with an asterisk and a plain one without", () => {
    const { rerender } = renderWithProviders(<FieldLabel label="Email" required />);
    expect(screen.getByText("Email")).toBeInTheDocument();
    expect(screen.getByText("*")).toBeInTheDocument();

    rerender(<FieldLabel label="Nickname" />);
    expect(screen.queryByText("*")).not.toBeInTheDocument();
  });

  it("FieldLabel renders an info tooltip button when a hint is given", () => {
    renderWithProviders(<FieldLabel label="Slug" hint="URL-safe identifier" />);
    // The hint surfaces as an accessible info affordance labelled by the field.
    expect(screen.getByRole("button", { name: "Slug" })).toBeInTheDocument();
  });
});
