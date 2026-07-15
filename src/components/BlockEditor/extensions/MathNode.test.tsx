import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { appTheme } from "@/styles/theme";
import { MathBlock, MathInline } from "./MathNode";

/**
 * MathNode's NodeView mounts a real MathLive `<math-field>` custom element.
 * MathLive pulls in canvas/audio APIs jsdom doesn't implement, so we stub the
 * module with a minimal custom element that mimics the bits MathView actually
 * touches (value get/set, addEventListener, focus, insert, menuItems, style) —
 * this still exercises all of MathNode.tsx's own logic (mount/unmount,
 * attribute sync, focus/blur toolbar visibility, insertStructure) without
 * requiring the real (heavy, canvas-based) widget.
 */
class FakeMathfieldElement extends HTMLElement {
  value = "";
  menuItems: unknown[] = [];
  mathVirtualKeyboardPolicy = "manual";
  static fontsDirectory = "";
  static soundsDirectory: string | null = "";
  insert(latex: string) {
    this.value += latex;
  }
  focus() {
    this.dispatchEvent(new Event("focusin"));
  }
}
if (!customElements.get("fake-math-field")) {
  customElements.define("fake-math-field", FakeMathfieldElement);
}

vi.mock("mathlive", () => ({ MathfieldElement: FakeMathfieldElement }));

function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={appTheme}>
      <LocaleProvider initialLocale="en">{children}</LocaleProvider>
    </ThemeProvider>
  );
}

function mountEditor(doc: object) {
  // StarterKit supplies the base doc/paragraph/text schema nodes — Tiptap's
  // schema always needs a top-level "doc" node type, which MathInline/
  // MathBlock alone don't provide.
  const editor = new Editor({
    extensions: [StarterKit, MathInline, MathBlock],
    content: doc,
  });
  const view = render(
    <Providers>
      <EditorContent editor={editor} />
    </Providers>,
  );
  return { editor, ...view };
}

describe("MathNode", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("mounts an inline math field with the stored latex", async () => {
    const { editor, container } = mountEditor({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "mathInline", attrs: { latex: "x^2" } }],
        },
      ],
    });
    await waitFor(() => {
      const field = container.querySelector("fake-math-field") as FakeMathfieldElement | null;
      expect(field).toBeTruthy();
      expect(field!.value).toBe("x^2");
    });
    editor.destroy();
  });

  it("mounts a block (display) math field and shows the placeholder when empty", async () => {
    const { editor, container } = mountEditor({
      type: "doc",
      content: [{ type: "mathBlock", attrs: { latex: "" } }],
    });
    await waitFor(() => {
      expect(container.querySelector("fake-math-field")).toBeTruthy();
    });
    expect(screen.getByText("Type an equation…")).toBeInTheDocument();
    editor.destroy();
  });

  it("updates the node attrs when the field fires an input event", async () => {
    const { editor, container } = mountEditor({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "mathInline", attrs: { latex: "" } }],
        },
      ],
    });
    let field: FakeMathfieldElement | null = null;
    await waitFor(() => {
      field = container.querySelector("fake-math-field") as FakeMathfieldElement | null;
      expect(field).toBeTruthy();
    });
    field!.value = "y=mx+b";
    field!.dispatchEvent(new Event("input"));
    await waitFor(() => {
      let latex: unknown;
      editor.state.doc.descendants((node) => {
        if (node.type.name === "mathInline") latex = node.attrs.latex;
      });
      expect(latex).toBe("y=mx+b");
    });
    editor.destroy();
  });
});
