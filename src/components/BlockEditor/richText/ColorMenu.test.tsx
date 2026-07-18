import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import type { Editor } from "@tiptap/react";
import ColorMenu from "./ColorMenu";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

function makeEditor() {
  const run = vi.fn();
  const setColor = vi.fn(() => ({ run }));
  const unsetColor = vi.fn(() => ({ run }));
  const toggleHighlight = vi.fn(() => ({ run }));
  const unsetHighlight = vi.fn(() => ({ run }));
  const focus = () => ({ setColor, unsetColor, toggleHighlight, unsetHighlight });
  const editor = {
    isActive: () => false,
    chain: () => ({ focus }),
  } as unknown as Editor;
  return { editor, setColor, unsetColor, toggleHighlight, unsetHighlight };
}

const renderT = (editor: Editor, kind: "text" | "highlight") =>
  render(
    <ThemeProvider theme={appTheme}>
      <ColorMenu editor={editor} kind={kind} />
    </ThemeProvider>,
  );

// The toolbar toggle is the only button before the popover opens (Tooltip gives
// no accessible name). Swatches are <div role="button">.
const openMenu = () => fireEvent.click(screen.getAllByRole("button")[0]);
const swatches = () =>
  screen.getAllByRole("button").filter((b) => b.tagName === "DIV" && b.hasAttribute("aria-label"));

describe("ColorMenu", () => {
  let h: ReturnType<typeof makeEditor>;
  beforeEach(() => {
    h = makeEditor();
  });

  it("applies a text color from the swatch grid", () => {
    renderT(h.editor, "text");
    openMenu();
    fireEvent.click(swatches()[0]);
    expect(h.setColor).toHaveBeenCalled();
  });

  it("clears the text color via the reset row", () => {
    renderT(h.editor, "text");
    openMenu();
    fireEvent.click(screen.getByText("editor.toolbar.clearColor"));
    expect(h.unsetColor).toHaveBeenCalled();
  });

  it("toggles a highlight color from the swatch grid", () => {
    renderT(h.editor, "highlight");
    openMenu();
    fireEvent.click(swatches()[0]);
    expect(h.toggleHighlight).toHaveBeenCalled();
  });

  it("clears a highlight via the reset row", () => {
    renderT(h.editor, "highlight");
    openMenu();
    fireEvent.click(screen.getByText("editor.toolbar.clearHighlight"));
    expect(h.unsetHighlight).toHaveBeenCalled();
  });
});
