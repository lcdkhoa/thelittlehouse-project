import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "@mui/material/styles";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { appTheme } from "@/styles/theme";
import { ImageNode } from "./ImageNode";

/**
 * ImageNode's NodeView (ImageView) only shows its floating toolbar while the
 * node is selected — mount a real editor with a single contentImage node and
 * drive selection via editor commands (jsdom has no real click-to-select-atom
 * behaviour for ProseMirror atoms).
 *
 * Icon buttons are `<Tooltip title={...}><IconButton/></Tooltip>` (no wrapping
 * span here, unlike Toolbar's `Btn`), so MUI clones `aria-label` straight onto
 * the button and `getByRole("button", { name })` resolves it directly.
 */
function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={appTheme}>
      <LocaleProvider initialLocale="en">{children}</LocaleProvider>
    </ThemeProvider>
  );
}

function mountEditor(attrs: Record<string, unknown> = {}) {
  // StarterKit supplies the base doc/paragraph/text schema nodes — Tiptap's
  // schema always needs a top-level "doc" node type.
  const editor = new Editor({
    extensions: [StarterKit, ImageNode],
    content: {
      type: "doc",
      content: [
        {
          type: "contentImage",
          attrs: { src: "https://example.com/a.png", alt: "alt text", ...attrs },
        },
        // A trailing empty paragraph gives the doc a real text position to
        // hold a cursor — without one, every selection in an image-only doc
        // resolves back to a NodeSelection on the (sole) atom.
        { type: "paragraph" },
      ],
    },
  });
  const view = render(
    <Providers>
      <EditorContent editor={editor} />
    </Providers>,
  );
  return { editor, ...view };
}

describe("ImageNode", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the image with its src/alt when not selected", async () => {
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    // ProseMirror's default initial selection resolves to a NodeSelection on
    // the image (an atom can't hold a text cursor) since it's the doc's first
    // content — deselect explicitly by moving into the trailing paragraph.
    editor.commands.setTextSelection(editor.state.doc.content.size);
    expect(container.querySelector("img")).toHaveAttribute("src", "https://example.com/a.png");
    expect(container.querySelector("img")).toHaveAttribute("alt", "alt text");
    // Toolbar only shows once selected — the NodeView's `selected` prop
    // updates on the next render after the selection change above, so wait
    // for it rather than asserting synchronously.
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /rotate right/i })).not.toBeInTheDocument(),
    );
    editor.destroy();
  });

  it("shows the floating toolbar once the node is selected", async () => {
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /rotate right/i })).toBeInTheDocument(),
    );
    editor.destroy();
  });

  it("rotates, flips, and realigns the image via toolbar controls", async () => {
    const user = userEvent.setup();
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /rotate right/i })).toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: /rotate right/i }));
    await user.click(screen.getByRole("button", { name: /flip horizontal/i }));
    await user.click(screen.getByRole("button", { name: /align left/i }));

    await waitFor(() => {
      let found: Record<string, unknown> | undefined;
      editor.state.doc.descendants((node) => {
        if (node.type.name === "contentImage") found = node.attrs;
      });
      expect(found?.rotation).toBe(90);
      expect(found?.flipH).toBe(true);
      expect(found?.align).toBe("left");
    });
    editor.destroy();
  });

  it("opens the resize slider and bumps width via +/- buttons", async () => {
    const user = userEvent.setup();
    // Width defaults to 100 = WIDTH_MAX, which disables the "increase"
    // button — start below max so it's actually clickable.
    const { editor, container } = mountEditor({ width: 50 });
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /resize/i })).toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: /resize/i }));
    await waitFor(() => expect(screen.getByText(/Width/)).toBeInTheDocument());

    // This control is disabled at max width, so it's wrapped in an extra
    // <span aria-label> (for tooltip-on-disabled support) alongside the real
    // <button> — getByLabelText matches both; getByRole resolves the button.
    await user.click(screen.getByRole("button", { name: "Increase 2%" }));
    await waitFor(() => {
      let width: unknown;
      editor.state.doc.descendants((node) => {
        if (node.type.name === "contentImage") width = node.attrs.width;
      });
      expect(width).toBe(52);
    });
    editor.destroy();
  });

  it("deletes the node via the delete toolbar button", async () => {
    const user = userEvent.setup();
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /delete image/i })).toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: /delete image/i }));
    await waitFor(() => {
      let count = 0;
      editor.state.doc.descendants((node) => {
        if (node.type.name === "contentImage") count += 1;
      });
      expect(count).toBe(0);
    });
    editor.destroy();
  });

  it("opens the replace-image dialog", async () => {
    const user = userEvent.setup();
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /replace image/i })).toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: /replace image/i }));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    editor.destroy();
  });

  it("renders without a src (empty image slot)", async () => {
    const { editor, container } = mountEditor({ src: "" });
    await waitFor(() => expect(container.querySelector("figure")).toBeInTheDocument());
    expect(container.querySelector("img")).not.toBeInTheDocument();
    editor.destroy();
  });
});
