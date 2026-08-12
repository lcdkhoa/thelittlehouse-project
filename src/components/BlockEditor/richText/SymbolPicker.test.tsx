import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import type { Editor } from "@tiptap/react";
import SymbolPicker from "./SymbolPicker";

let allowed = true;
const openUpgrade = vi.fn();
vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));
vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: () => ({ allowed }),
  useEntitlements: () => ({ openUpgrade }),
}));

const run = vi.fn();
const insertContent = vi.fn(() => ({ run }));
const editor = {
  chain: () => ({ focus: () => ({ insertContent }) }),
} as unknown as Editor;

const renderT = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <SymbolPicker editor={editor} />
    </ThemeProvider>,
  );

// Symbol cells are <div role="button">; MUI tab buttons are real <button>.
const symbolCells = () =>
  screen
    .getAllByRole("button")
    .filter((b) => b.tagName === "DIV" && b.getAttribute("tabindex") === "0");

describe("SymbolPicker", () => {
  beforeEach(() => {
    allowed = true;
    openUpgrade.mockClear();
    insertContent.mockClear();
    run.mockClear();
  });

  it("opens the upgrade modal when the math feature is locked", () => {
    allowed = false;
    renderT();
    fireEvent.click(screen.getByRole("button"));
    expect(openUpgrade).toHaveBeenCalled();
    expect(symbolCells()).toHaveLength(0); // popover never opened
  });

  it("opens the symbol popover and inserts a symbol when allowed", () => {
    renderT();
    fireEvent.click(screen.getByRole("button"));
    const cells = symbolCells();
    expect(cells.length).toBeGreaterThan(0);
    fireEvent.click(cells[0]);
    expect(insertContent).toHaveBeenCalled();
    expect(run).toHaveBeenCalled();
  });
});
