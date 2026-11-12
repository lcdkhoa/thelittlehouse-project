import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../test/render";
import RowActionsMenu, { type RowAction } from "./RowActionsMenu";

const actions = (onEdit: () => void, onDelete: () => void): RowAction[] => [
  { key: "edit", label: "Edit", icon: null, onSelect: onEdit },
  { key: "delete", label: "Delete", icon: null, onSelect: onDelete, danger: true },
];

describe("RowActionsMenu", () => {
  it("RowActionsMenu shows the view link and lists actions with danger last", async () => {
    renderWithProviders(
      <RowActionsMenu
        actions={actions(vi.fn(), vi.fn())}
        viewHref="/admin/templates/42"
        viewLabel="View template"
        rowLabel="Template A"
      />,
    );

    expect(screen.getByRole("link", { name: "View template" }).getAttribute("href")).toBe(
      "/admin/templates/42",
    );

    await userEvent.click(screen.getByRole("button", { name: "Actions for Template A" }));

    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["View template", "Edit", "Delete"]);
    expect(items[0].getAttribute("href")).toBe("/admin/templates/42");
  });

  it("RowActionsMenu clicks do not bubble to the row", async () => {
    const onSelect = vi.fn();
    const onRowClick = vi.fn();

    renderWithProviders(
      <div onClick={onRowClick}>
        <RowActionsMenu
          actions={[{ key: "edit", label: "Edit", icon: null, onSelect }]}
          viewLabel="View template"
          rowLabel="Template A"
        />
      </div>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Actions for Template A" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it("opening the menu and clicking view do not trigger the row click", async () => {
    const rowSpy = vi.fn();
    const onSelect = vi.fn();

    renderWithProviders(
      <div onClick={rowSpy}>
        <RowActionsMenu
          actions={[{ key: "edit", label: "Edit", icon: null, onSelect }]}
          viewHref="/x"
          viewLabel="View"
          rowLabel="Row"
        />
      </div>,
    );

    await userEvent.click(screen.getByRole("link", { name: "View" }));

    expect(rowSpy).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Actions for Row" }));

    expect(rowSpy).not.toHaveBeenCalled();
  });

  it("shows the menu with only the view item when there are no actions", async () => {
    renderWithProviders(
      <RowActionsMenu actions={[]} viewHref="/x" viewLabel="View" rowLabel="Row" />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Actions for Row" }));

    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["View"]);
  });

  it("renders nothing clickable when there is neither a view link nor actions", () => {
    renderWithProviders(<RowActionsMenu actions={[]} viewLabel="View" rowLabel="Row" />);

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("a navigation action renders as a link with its href", async () => {
    renderWithProviders(
      <RowActionsMenu
        actions={[{ key: "open", label: "Open", icon: null, href: "/courses/x" }]}
        viewLabel="View"
        rowLabel="Row"
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Actions for Row" }));

    const item = await screen.findByRole("menuitem", { name: "Open" });
    expect(item).toHaveAttribute("href", "/courses/x");
  });

  it("pressing Escape closes the row menu", async () => {
    renderWithProviders(
      <RowActionsMenu actions={actions(vi.fn(), vi.fn())} viewLabel="View" rowLabel="Row" />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Actions for Row" }));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull();
    });
  });

  it("arrow down moves focus to the next item", async () => {
    renderWithProviders(
      <RowActionsMenu actions={actions(vi.fn(), vi.fn())} viewLabel="View" rowLabel="Row" />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Actions for Row" }));
    const items = await screen.findAllByRole("menuitem");
    expect(items).toHaveLength(2);

    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(items[1]);
  });

  it("keyboard Enter on a menu item does not reach the row", async () => {
    const rowKeySpy = vi.fn();
    const onSelect = vi.fn();

    renderWithProviders(
      <div onKeyDown={rowKeySpy}>
        <RowActionsMenu
          actions={[{ key: "edit", label: "Edit", icon: null, onSelect }]}
          viewLabel="View"
          rowLabel="Row"
        />
      </div>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Actions for Row" }));
    const editItem = await screen.findByRole("menuitem", { name: "Edit" });
    editItem.focus();

    await userEvent.keyboard("{Enter}");

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(rowKeySpy).not.toHaveBeenCalled();
  });

  it("keyboard Enter on a link action does not reach the row", async () => {
    const rowKeySpy = vi.fn();

    renderWithProviders(
      <div onKeyDown={rowKeySpy}>
        <RowActionsMenu
          actions={[{ key: "open", label: "Open", icon: null, href: "/courses/x" }]}
          viewLabel="View"
          rowLabel="Row"
        />
      </div>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Actions for Row" }));
    const openItem = await screen.findByRole("menuitem", { name: "Open" });
    openItem.focus();

    await userEvent.keyboard("{Enter}");

    expect(rowKeySpy).not.toHaveBeenCalled();
  });
});
