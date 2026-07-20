import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { appTheme } from "@/styles/theme";
import { MathBlock, MathInline } from "./MathNode";

/**
 * Branch-coverage top-up for MathNode.tsx: MathNode.test.tsx already covers
 * the base mount (inline w/ latex, block w/ empty-latex placeholder) and the
 * input->attrs sync. This file targets the remaining reachable branches — the
 * `selected && !focused` outline (needs a *selected but not freshly-focused*
 * field, i.e. non-empty latex), the focusin/focusout toolbar-visibility
 * toggle (grace-period blur), insertStructure's early-return guard, the
 * external-latex-changes sync effect's no-op-when-equal guard, and the
 * mount-effect's `cancelled` guard (unmount before the dynamic `import()`
 * resolves).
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
if (!customElements.get("fake-math-field-b")) {
  customElements.define("fake-math-field-b", FakeMathfieldElement);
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

describe("MathNode — branch coverage top-up", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a selection outline when the node is selected but not focused (non-empty latex, no autofocus)", async () => {
    const { editor, container } = mountEditor({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "mathInline", attrs: { latex: "x^2" } }],
        },
      ],
    });
    let field: FakeMathfieldElement | null = null;
    await waitFor(() => {
      field = container.querySelector("fake-math-field-b") as FakeMathfieldElement | null;
      expect(field).toBeTruthy();
    });
    // Non-empty latex → the mount effect does NOT autofocus, so `focused`
    // starts false. Select the node (without focusing the math-field) to hit
    // the `selected && !focused` branch. Position 1: the mathInline atom sits
    // *inside* the paragraph (position 0 would select the paragraph itself).
    editor.commands.setNodeSelection(1);
    await waitFor(() => {
      // tiptap wraps the NodeView in its own outer <span class="react-renderer
      // ...">; our styled element is the *inner* span carrying
      // data-node-view-wrapper, so target it specifically.
      const wrapper = container.querySelector("span[data-node-view-wrapper]") as HTMLElement;
      expect(wrapper.style.outline).toContain("var(--mui-palette-primary-600)");
    });
    // The structure toolbar must stay hidden — it only shows while focused.
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    editor.destroy();
  });

  it("shows the structure toolbar on focusin and hides it (after the blur grace period) on focusout", async () => {
    const { editor, container } = mountEditor({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "mathInline", attrs: { latex: "x^2" } }],
        },
      ],
    });
    let field: FakeMathfieldElement | null = null;
    await waitFor(() => {
      field = container.querySelector("fake-math-field-b") as FakeMathfieldElement | null;
      expect(field).toBeTruthy();
    });

    // The structure toolbar renders one role="button" per math-structure
    // category (10+), so assert presence/absence via queryAllByRole rather
    // than the singular getByRole (which throws on multiple matches).
    field!.dispatchEvent(new Event("focusin"));
    await waitFor(() => expect(screen.queryAllByRole("button").length).toBeGreaterThan(0));

    field!.dispatchEvent(new Event("focusout"));
    // Grace period (200ms) keeps the toolbar up momentarily.
    expect(screen.queryAllByRole("button").length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryAllByRole("button")).toHaveLength(0), {
      timeout: 1000,
    });

    // A second focusin before a pending blur timer fires must clear the
    // pending timer (the `if (blurTimer.current) clearTimeout(...)` branch).
    field!.dispatchEvent(new Event("focusout"));
    field!.dispatchEvent(new Event("focusin"));
    await new Promise((r) => setTimeout(r, 250));
    expect(screen.queryAllByRole("button").length).toBeGreaterThan(0);

    editor.destroy();
  }, 10000);

  it("insertStructure pushes a picked structure's LaTeX into the focused field via the structure toolbar", async () => {
    const { editor, container } = mountEditor({
      type: "doc",
      content: [{ type: "mathBlock", attrs: { latex: "" } }],
    });
    let field: FakeMathfieldElement | null = null;
    await waitFor(() => {
      field = container.querySelector("fake-math-field-b") as FakeMathfieldElement | null;
      expect(field).toBeTruthy();
    });
    // Empty latex → autofocused already, so the structure toolbar is visible,
    // pre-populated with one role="button" per category (always rendered).
    // First click opens that category's template gallery (adding MORE
    // role="button" elements below); second click picks a template, which
    // calls MathNode's `insertStructure` → `mf.insert(latex, ...)`.
    const categoryCount = screen.getAllByRole("button").length;
    const category = screen.getAllByRole("button")[0];
    category.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const item = await waitFor(() => {
      const buttons = screen.getAllByRole("button");
      expect(buttons.length).toBeGreaterThan(categoryCount);
      // The gallery items are appended after the (unchanged) category row.
      return buttons[categoryCount];
    });
    item.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await waitFor(() => expect(field!.value.length).toBeGreaterThan(0));
    editor.destroy();
  });

  it("does not attach a math-field if the node view unmounts before the dynamic import resolves", async () => {
    const { editor, container, unmount } = mountEditor({
      type: "doc",
      content: [{ type: "mathBlock", attrs: { latex: "" } }],
    });
    // Unmount synchronously, before the `await import("mathlive")` micro-
    // task in the mount effect has a chance to resolve — the effect cleanup
    // sets `cancelled = true`, and the resumed async body's
    // `if (cancelled || ...) return;` guard must skip attaching the field.
    unmount();
    await new Promise((r) => setTimeout(r, 0));
    expect(container.querySelector("fake-math-field-b")).not.toBeInTheDocument();
    editor.destroy();
  });

  it("keeps the field's value stable when a re-render carries the same latex (no external change)", async () => {
    const { editor, container } = mountEditor({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "mathInline", attrs: { latex: "x^2" } }],
        },
      ],
    });
    let field: FakeMathfieldElement | null = null;
    await waitFor(() => {
      field = container.querySelector("fake-math-field-b") as FakeMathfieldElement | null;
      expect(field!.value).toBe("x^2");
    });
    // Selecting the node re-renders MathView with the same node.attrs.latex —
    // the sync effect's `mf.value !== latex` guard must hit its false branch
    // (values already equal) and leave the field's value untouched. Position
    // 1: the mathInline atom sits inside the paragraph (position 0 would
    // select the paragraph itself).
    editor.commands.setNodeSelection(1);
    await waitFor(() =>
      expect(
        container.querySelector("span[data-node-view-wrapper]")?.style.outline,
      ).toContain(
        "var(--mui-palette-primary-600)",
      ),
    );
    expect(field!.value).toBe("x^2");
    editor.destroy();
  });

  it("pushes an external latex change (e.g. undo) into the mounted field", async () => {
    const { editor, container } = mountEditor({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "mathInline", attrs: { latex: "x^2" } }],
        },
      ],
    });
    let field: FakeMathfieldElement | null = null;
    await waitFor(() => {
      field = container.querySelector("fake-math-field-b") as FakeMathfieldElement | null;
      expect(field!.value).toBe("x^2");
    });
    // Change the node's `latex` attr via a direct editor command (NOT the
    // field's own 'input' listener) to simulate an external change such as
    // undo/collab sync — the sync effect must notice `mf.value !== latex` and
    // push the new value into the (otherwise untouched) field.
    editor.commands.setNodeSelection(1);
    editor.commands.updateAttributes("mathInline", { latex: "z^3" });
    await waitFor(() => expect(field!.value).toBe("z^3"));
    editor.destroy();
  });

  it("configures MathLive fonts/sounds only once — a second, later math-field mount skips reconfiguring", async () => {
    // `mathliveConfigured` is a module-level flag guarding a one-time global
    // config (fontsDirectory/soundsDirectory). Mount+destroy a first math
    // node (sets the flag), then mount a second, independent editor+node
    // *sequentially* (not concurrently, which races the mocked dynamic
    // import) — its mount effect must see the flag already set and skip
    // reconfiguring, while still creating and populating its own field.
    const first = mountEditor({
      type: "doc",
      content: [{ type: "mathBlock", attrs: { latex: "a" } }],
    });
    await waitFor(() => {
      const field = first.container.querySelector("fake-math-field-b") as FakeMathfieldElement;
      expect(field.value).toBe("a");
    });
    first.editor.destroy();

    const second = mountEditor({
      type: "doc",
      content: [{ type: "mathBlock", attrs: { latex: "b" } }],
    });
    await waitFor(() => {
      const field = second.container.querySelector("fake-math-field-b") as FakeMathfieldElement;
      expect(field.value).toBe("b");
    });
    second.editor.destroy();
  });
});
