import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernBreadcrumb from "./index";

/**
 * ModernBreadcrumb — link / onClick / current-page crumb variants. The last crumb
 * is plain text (aria-current="page"); non-last crumbs are links or guarded
 * buttons.
 */

describe("<ModernBreadcrumb />", () => {
  it("renders nothing for an empty trail", () => {
    const { container } = renderWithProviders(<ModernBreadcrumb items={[]} />);
    expect(container.querySelector("nav")).toBeNull();
  });

  it("renders href crumbs as links and the last as current page", () => {
    renderWithProviders(
      <ModernBreadcrumb
        items={[
          { label: "Home", href: "/" },
          { label: "Courses", href: "/courses" },
          { label: "Intro" },
        ]}
      />,
    );
    const homeLink = screen.getByText("Home").closest("a");
    expect(homeLink).toHaveAttribute("href", "/");
    expect(screen.getByText("Intro")).toHaveAttribute("aria-current", "page");
  });

  it("uses a guarded button when onClick is provided (takes precedence over href)", async () => {
    const onClick = vi.fn();
    renderWithProviders(
      <ModernBreadcrumb
        items={[
          { label: "Editor", href: "/editor", onClick },
          { label: "Lesson" },
        ]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Editor" }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
