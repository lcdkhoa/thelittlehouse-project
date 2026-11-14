import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../test/render";
import ModernSearchBar, { type ModernSearchBarProps } from "./index";

function Harness({
  initialValue = "",
  ...props
}: Omit<ModernSearchBarProps, "value" | "onChange"> & { initialValue?: string }) {
  const [value, setValue] = useState(initialValue);

  return <ModernSearchBar {...props} value={value} onChange={setValue} />;
}

describe("ModernSearchBar", () => {
  it("slash focuses the input from the page body", () => {
    renderWithProviders(<Harness id="search-bar" aria-label="Tìm" />);
    const input = screen.getByRole("searchbox", { name: "Tìm" });

    fireEvent.keyDown(document.body, { key: "/" });

    expect(input).toHaveFocus();
  });

  it("slash typed in another input stays in that input", () => {
    renderWithProviders(
      <>
        <Harness id="search-bar" aria-label="Tìm" />
        <input aria-label="other" />
      </>,
    );
    const other = screen.getByLabelText("other");
    const input = screen.getByRole("searchbox", { name: "Tìm" });

    other.focus();
    expect(fireEvent.keyDown(other, { key: "/" })).toBe(true);

    expect(other).toHaveFocus();
    expect(input).not.toHaveFocus();
  });

  it("slash inside contenteditable is ignored", () => {
    renderWithProviders(
      <>
        <Harness id="search-bar" aria-label="Tìm" />
        <div contentEditable data-testid="editor" />
      </>,
    );
    const input = screen.getByRole("searchbox", { name: "Tìm" });
    const editor = screen.getByTestId("editor");

    editor.focus();
    expect(fireEvent.keyDown(editor, { key: "/" })).toBe(true);

    expect(input).not.toHaveFocus();
  });

  it("shortcut=false ignores slash", () => {
    renderWithProviders(<Harness id="search-bar" aria-label="Tìm" shortcut={false} />);
    const input = screen.getByRole("searchbox", { name: "Tìm" });

    fireEvent.keyDown(document.body, { key: "/" });

    expect(input).not.toHaveFocus();
  });

  it("clear button calls onClear and refocuses the input", () => {
    const onClear = vi.fn();
    renderWithProviders(
      <Harness id="search-bar" aria-label="Tìm" initialValue="abc" onClear={onClear} />,
    );
    const input = screen.getByRole("searchbox", { name: "Tìm" });

    fireEvent.click(screen.getByRole("button"));

    expect(onClear).toHaveBeenCalledTimes(1);
    expect(input).toHaveFocus();
  });

  it("Escape with text clears and stops propagation", () => {
    const spy = vi.fn();
    renderWithProviders(
      <div onKeyDown={spy}>
        <Harness id="search-bar" aria-label="Tìm" initialValue="abc" />
      </div>,
    );
    const input = screen.getByRole("searchbox", { name: "Tìm" });

    fireEvent.keyDown(input, { key: "Escape" });

    expect(input).toHaveValue("");
    expect(spy).not.toHaveBeenCalled();
  });

  it("Escape when empty propagates", () => {
    const spy = vi.fn();
    renderWithProviders(
      <div onKeyDown={spy}>
        <Harness id="search-bar" aria-label="Tìm" />
      </div>,
    );
    const input = screen.getByRole("searchbox", { name: "Tìm" });

    fireEvent.keyDown(input, { key: "Escape" });

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("has the given id and aria-label", () => {
    renderWithProviders(<Harness id="search-bar" aria-label="Tìm" />);
    const input = screen.getByRole("searchbox", { name: "Tìm" });

    expect(input).toHaveAttribute("id", "search-bar");
  });

  it("calls the caller onKeyDown", () => {
    const onKeyDown = vi.fn();
    renderWithProviders(<Harness id="search-bar" aria-label="Tìm" onKeyDown={onKeyDown} />);
    const input = screen.getByRole("searchbox", { name: "Tìm" });

    fireEvent.keyDown(input, { key: "Enter" });

    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(onKeyDown.mock.calls[0][0]).toMatchObject({ key: "Enter" });
  });
});
