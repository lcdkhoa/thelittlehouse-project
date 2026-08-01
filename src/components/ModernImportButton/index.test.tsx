import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, screen } from "../../../test/render";
import ModernImportButton from "./index";

describe("<ModernImportButton />", () => {
  it("renders the trigger as a secondary ModernButton by default", () => {
    renderWithProviders(
      <ModernImportButton
        label="Import"
        options={[{ id: "json", label: "From JSON", onClick: () => {} }]}
      />,
    );
    const btn = screen.getByRole("button", { name: "Import" });
    expect(btn).toHaveAttribute("data-variant", "secondary");
  });

  it("opens a menu and invokes the chosen option", async () => {
    const onDocx = vi.fn();
    const onJson = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <ModernImportButton
        label="Import"
        options={[
          { id: "docx", label: "From Word", onClick: onDocx },
          { id: "json", label: "From JSON", onClick: onJson },
        ]}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Import" }));
    expect(await screen.findByRole("menuitem", { name: /from word/i })).toBeInTheDocument();

    await user.click(screen.getByRole("menuitem", { name: /from json/i }));
    expect(onJson).toHaveBeenCalledTimes(1);
    expect(onDocx).not.toHaveBeenCalled();
  });

  it("keeps a locked option clickable (upgrade path)", async () => {
    const onLocked = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <ModernImportButton
        label="Import"
        options={[{ id: "docx", label: "From Word", onClick: onLocked, locked: true }]}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Import" }));
    const item = await screen.findByRole("menuitem", { name: /from word/i });
    expect(item).not.toHaveAttribute("aria-disabled", "true");
    await user.click(item);
    expect(onLocked).toHaveBeenCalledTimes(1);
  });

  it("disables the trigger when there are no options", () => {
    renderWithProviders(<ModernImportButton label="Import" options={[]} />);
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
  });

  it("disables the trigger when disabled is set", () => {
    renderWithProviders(
      <ModernImportButton
        label="Import"
        disabled
        options={[{ id: "json", label: "From JSON", onClick: () => {} }]}
      />,
    );
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
  });

  it("renders a bank-style third option when provided", async () => {
    const onBank = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <ModernImportButton
        label="Import"
        options={[
          { id: "docx", label: "From Word", onClick: () => {} },
          { id: "bank", label: "From bank", onClick: onBank },
          { id: "json", label: "From JSON", onClick: () => {} },
        ]}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Import" }));
    await user.click(await screen.findByRole("menuitem", { name: /from bank/i }));
    expect(onBank).toHaveBeenCalledTimes(1);
  });
});
