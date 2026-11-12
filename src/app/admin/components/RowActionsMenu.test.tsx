import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../../test/render";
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
    expect(items.map((item) => item.textContent)).toEqual(["Edit", "Delete"]);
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
});
