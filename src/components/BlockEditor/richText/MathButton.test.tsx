import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import type { Editor } from "@tiptap/react";
import MathButton from "./MathButton";

let allowed = true;
const openUpgrade = vi.fn();
vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));
vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: () => ({ allowed }),
  useEntitlements: () => ({ openUpgrade }),
}));

// A chainable tiptap editor stub: every step returns the same chain object so
// `.chain().focus().insertContent(...).insertContent(" ").run()` resolves, and
// we can inspect the payload the component handed to `insertContent`.
function makeEditor(active = false) {
  const run = vi.fn();
  const chain: Record<string, unknown> = {};
  chain.focus = () => chain;
  chain.insertContent = vi.fn(() => chain);
  chain.run = run;
  const editor = {
    isActive: (name: string) => (name === "mathInline" ? active : false),
    chain: () => chain,
  } as unknown as Editor;
  return { editor, insertContent: chain.insertContent as ReturnType<typeof vi.fn>, run };
}

const renderT = (editor: Editor) =>
  render(
    <ThemeProvider theme={appTheme}>
      <MathButton editor={editor} />
    </ThemeProvider>,
  );

describe("MathButton", () => {
  beforeEach(() => {
    allowed = true;
    openUpgrade.mockClear();
  });

  it("inserts an empty mathInline node when the feature is allowed", () => {
    const { editor, insertContent, run } = makeEditor();
    renderT(editor);
    fireEvent.click(screen.getByRole("button"));

    expect(openUpgrade).not.toHaveBeenCalled();
    expect(insertContent).toHaveBeenCalledWith({
      type: "mathInline",
      attrs: { latex: "" },
    });
    // followed by the trailing space, then committed
    expect(insertContent).toHaveBeenCalledWith(" ");
    expect(run).toHaveBeenCalled();
  });

  it("opens the upgrade modal and inserts nothing when locked", () => {
    allowed = false;
    const { editor, insertContent, run } = makeEditor();
    renderT(editor);
    fireEvent.click(screen.getByRole("button"));

    expect(openUpgrade).toHaveBeenCalledWith("rich_editor_math");
    expect(insertContent).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
});
