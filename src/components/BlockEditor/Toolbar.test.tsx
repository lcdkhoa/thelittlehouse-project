import type { ReactNode } from "react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Editor } from "@tiptap/core";
import { renderWithProviders } from "../../../test/render";
import { EntitlementProvider } from "@/contexts/EntitlementContext";
import { buildExtensions } from "./extensions";
import Toolbar from "./Toolbar";

/**
 * Toolbar renders against a real (headless) Tiptap editor instance — Tiptap can
 * run without ever attaching EditorContent to the DOM, which keeps these tests
 * fast while still exercising the toolbar's editor.chain()/isActive() branches.
 * The Toolbar pulls in SymbolPicker/MathButton, which read `useFeature` — wrap
 * in a real EntitlementProvider so those don't throw (same pattern as
 * src/contexts/EntitlementContext.test.tsx).
 *
 * Each icon button is `<Tooltip title={...}><span><IconButton/></span></Tooltip>`
 * — MUI's Tooltip clones the `aria-label` onto the immediate child, which here
 * is the wrapping `<span>`, not the `<button>` itself. So the button has no
 * accessible name of its own; select it via the aria-label on its wrapper span
 * instead of `getByRole("button", { name })` / `getByTitle` (no `title` attr
 * is actually rendered).
 */
vi.mock("@/brands/BrandContext", () => ({ useBrand: () => ({ flags: { billing: true } }) }));
vi.mock("@/components/ModernUpgradeModal", () => ({ default: () => null }));

const snapshot = {
  planKey: "ultra",
  isAdmin: false,
  values: {},
  catalog: [],
} as never;

function renderToolbar(ui: ReactNode) {
  return renderWithProviders(<EntitlementProvider snapshot={snapshot}>{ui}</EntitlementProvider>);
}

function iconBtn(label: string): HTMLElement {
  const el = document.querySelector(`[aria-label="${CSS.escape(label)}"] button`);
  if (!el) throw new Error(`icon button not found for aria-label: ${label}`);
  return el as HTMLElement;
}

function makeEditor(content = "<p>Hello world</p>") {
  return new Editor({
    extensions: buildExtensions("placeholder"),
    content,
  });
}

describe("Toolbar", () => {
  let editor: Editor;

  beforeEach(() => {
    editor = makeEditor();
  });

  afterEach(() => {
    editor.destroy();
  });

  it("renders nothing when editor is null", () => {
    const { container } = renderToolbar(<Toolbar editor={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the toolbar buttons", () => {
    renderToolbar(<Toolbar editor={editor} />);
    expect(iconBtn("Undo (Ctrl+Z)")).toBeInTheDocument();
    expect(iconBtn("Redo (Ctrl+Y)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /text style/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^align$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^insert$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /more tools/i })).toBeInTheDocument();
  });

  it("toggles bold on the current selection", async () => {
    const user = userEvent.setup();
    editor.commands.selectAll();
    renderToolbar(<Toolbar editor={editor} />);
    await user.click(iconBtn("Bold (Ctrl+B)"));
    expect(editor.isActive("bold")).toBe(true);
  });

  it("toggles a heading level", async () => {
    const user = userEvent.setup();
    renderToolbar(<Toolbar editor={editor} />);
    await user.click(screen.getByRole("button", { name: /text style/i }));
    await user.click(screen.getByRole("menuitem", { name: /heading 2/i }));
    expect(editor.isActive("heading", { level: 2 })).toBe(true);
  });

  it("toggles bullet and ordered lists", async () => {
    const user = userEvent.setup();
    renderToolbar(<Toolbar editor={editor} />);
    await user.click(iconBtn("Bullet list (Ctrl+Shift+8)"));
    expect(editor.isActive("bulletList")).toBe(true);
    await user.click(iconBtn("Numbered list (Ctrl+Shift+9)"));
    expect(editor.isActive("orderedList")).toBe(true);
  });

  it("toggles blockquote", async () => {
    const user = userEvent.setup();
    renderToolbar(<Toolbar editor={editor} />);
    await user.click(iconBtn("Quote (Ctrl+Shift+B)"));
    expect(editor.isActive("blockquote")).toBe(true);
  });

  it("sets text alignment", async () => {
    const user = userEvent.setup();
    renderToolbar(<Toolbar editor={editor} />);
    await user.click(screen.getByRole("button", { name: /^align$/i }));
    await user.click(screen.getByRole("menuitem", { name: /align center/i }));
    expect(editor.isActive({ textAlign: "center" })).toBe(true);
  });

  it("inserts a callout node", async () => {
    const user = userEvent.setup();
    renderToolbar(<Toolbar editor={editor} />);
    await user.click(screen.getByRole("button", { name: /^insert$/i }));
    await user.click(screen.getByRole("menuitem", { name: /callout/i }));
    await waitFor(() =>
      expect(editor.getJSON().content?.some((n) => n.type === "callout")).toBe(true),
    );
  });

  it("inserts a horizontal rule", async () => {
    const user = userEvent.setup();
    renderToolbar(<Toolbar editor={editor} />);
    await user.click(screen.getByRole("button", { name: /^insert$/i }));
    await user.click(screen.getByRole("menuitem", { name: /horizontal rule/i }));
    await waitFor(() =>
      expect(editor.getJSON().content?.some((n) => n.type === "horizontalRule")).toBe(true),
    );
  });

  it("inserts a table", async () => {
    const user = userEvent.setup();
    renderToolbar(<Toolbar editor={editor} />);
    await user.click(screen.getByRole("button", { name: /^insert$/i }));
    await user.click(screen.getByRole("menuitem", { name: /table/i }));
    await waitFor(() =>
      expect(editor.getJSON().content?.some((n) => n.type === "table")).toBe(true),
    );
  });

  it("disables undo/redo appropriately", () => {
    const fresh = new Editor({ extensions: buildExtensions("ph"), content: "" });
    renderToolbar(<Toolbar editor={fresh} />);
    expect(iconBtn("Undo (Ctrl+Z)")).toBeDisabled();
    fresh.destroy();
  });

  it("opens the image picker dialog", async () => {
    const user = userEvent.setup();
    renderToolbar(<Toolbar editor={editor} />);
    await user.click(iconBtn("Image"));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
  });

  it("opens the video url dialog", async () => {
    const user = userEvent.setup();
    renderToolbar(<Toolbar editor={editor} />);
    await user.click(screen.getByRole("button", { name: /^insert$/i }));
    await user.click(screen.getByRole("menuitem", { name: /video/i }));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
  });
});
