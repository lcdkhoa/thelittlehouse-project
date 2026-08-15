import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "@mui/material/styles";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { appTheme } from "@/styles/theme";
import { ImageNode } from "./ImageNode";

/**
 * Branch-coverage top-up for ImageNode.tsx: ImageNode.test.tsx already covers
 * the base render/select/rotate/flip/align/delete/replace-open/empty-src
 * paths. This file targets the remaining reachable branches — the resize
 * width min/max disabled guards, the Slider's own onChange handler (as
 * opposed to the +/- buttons), the flipV toggle, the reset-on-deselect effect,
 * and the replace-dialog's alt/caption fallback-vs-override branches (via a
 * lightweight local mock of the heavy ImagePickerDialog).
 */

vi.mock("@/components/Media/ImagePickerDialog", () => ({
  default: ({
    open,
    onClose,
    onSelect,
  }: {
    open: boolean;
    onClose: () => void;
    onSelect: (img: { url: string; alt: string; caption: string }) => void;
  }) =>
    open ? (
      <>
        <button
          type="button"
          onClick={() => onSelect({ url: "https://example.com/new.png", alt: "", caption: "" })}
        >
          mock-select-no-meta
        </button>
        <button
          type="button"
          onClick={() =>
            onSelect({
              url: "https://example.com/new2.png",
              alt: "picked alt",
              caption: "picked caption",
            })
          }
        >
          mock-select-with-meta
        </button>
        <button type="button" onClick={onClose}>
          mock-close
        </button>
      </>
    ) : null,
}));

function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={appTheme}>
      <LocaleProvider initialLocale="en">{children}</LocaleProvider>
    </ThemeProvider>
  );
}

function mountEditor(attrs: Record<string, unknown> = {}) {
  const editor = new Editor({
    extensions: [StarterKit, ImageNode],
    content: {
      type: "doc",
      content: [
        {
          type: "contentImage",
          attrs: {
            src: "https://example.com/a.png",
            alt: "alt text",
            caption: "orig cap",
            ...attrs,
          },
        },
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

function currentAttrs(editor: Editor): Record<string, unknown> | undefined {
  let found: Record<string, unknown> | undefined;
  editor.state.doc.descendants((node) => {
    if (node.type.name === "contentImage") found = node.attrs;
  });
  return found;
}

describe("ImageNode — branch coverage top-up", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("disables the decrease-width button at the minimum width", async () => {
    const { editor, container } = mountEditor({ width: 20 });
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /resize/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: /resize/i }));
    await waitFor(() => expect(screen.getByText(/Width/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Decrease 2%" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Increase 2%" })).not.toBeDisabled();
    editor.destroy();
  });

  it("disables the increase-width button at the maximum width (default 100)", async () => {
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /resize/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: /resize/i }));
    await waitFor(() => expect(screen.getByText(/Width/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Increase 2%" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Decrease 2%" })).not.toBeDisabled();
    editor.destroy();
  });

  it("updates the width via the Slider's own onChange (not the +/- buttons)", async () => {
    const { editor, container } = mountEditor({ width: 50 });
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /resize/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: /resize/i }));
    await waitFor(() => expect(screen.getByText(/Width/)).toBeInTheDocument());

    const slider = container.querySelector('input[type="range"]') as HTMLInputElement;
    expect(slider).toBeTruthy();
    fireEvent.change(slider, { target: { value: "80" } });

    await waitFor(() => expect(currentAttrs(editor)?.width).toBe(80));
    editor.destroy();
  });

  it("decreases width via the '-' button", async () => {
    const { editor, container } = mountEditor({ width: 50 });
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /resize/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: /resize/i }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Decrease 2%" })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Decrease 2%" }));
    await waitFor(() => expect(currentAttrs(editor)?.width).toBe(48));
    editor.destroy();
  });

  it("rotates left via the rotate-left button", async () => {
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /rotate left/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: /rotate left/i }));
    await waitFor(() => expect(currentAttrs(editor)?.rotation).toBe(270));
    editor.destroy();
  });

  it("realigns to center via the align-center button", async () => {
    const { editor, container } = mountEditor({ align: "left" });
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    // i18n: this button's accessible name is just "Center" (imageMenu.alignCenter).
    await waitFor(() => expect(screen.getByRole("button", { name: "Center" })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Center" }));
    await waitFor(() => expect(currentAttrs(editor)?.align).toBe("center"));
    editor.destroy();
  });

  it("closes the replace-image dialog via its onClose without changing the image", async () => {
    const user = userEvent.setup();
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /replace image/i })).toBeInTheDocument(),
    );
    await user.click(screen.getByRole("button", { name: /replace image/i }));
    await waitFor(() => expect(screen.getByText("mock-close")).toBeInTheDocument());
    await user.click(screen.getByText("mock-close"));

    await waitFor(() => expect(screen.queryByText("mock-close")).not.toBeInTheDocument());
    expect(currentAttrs(editor)?.src).toBe("https://example.com/a.png");
    editor.destroy();
  });

  it("colors the align-right button active when align is right", async () => {
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /align right/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: /align right/i }));
    await waitFor(() => expect(currentAttrs(editor)?.align).toBe("right"));
    editor.destroy();
  });

  it("parses rotation/width/align attrs from HTML (falling back to defaults when absent)", async () => {
    // parseHTML for rotation/width/align only runs when the doc is built from
    // HTML (paste, or an HTML `content` string) — none of the JSON-content
    // tests elsewhere exercise it. One <img> carries every data-* attribute
    // (hits the "parsed value" branch of each `Number(...) || default` /
    // `... || "center"`); the other carries none (hits the fallback branch).
    const editor = new Editor({
      extensions: [StarterKit, ImageNode],
      content:
        '<img src="https://example.com/a.png" alt="a" data-rotation="180" data-width="75" data-align="left" data-flip-h="true" data-flip-v="true">' +
        '<img src="https://example.com/b.png" alt="b">',
    });
    render(
      <Providers>
        <EditorContent editor={editor} />
      </Providers>,
    );

    const found: Record<string, unknown>[] = [];
    await waitFor(() => {
      found.length = 0;
      editor.state.doc.descendants((node) => {
        if (node.type.name === "contentImage") found.push(node.attrs);
      });
      expect(found).toHaveLength(2);
    });

    const [withAttrs, withoutAttrs] = found;
    expect(withAttrs).toMatchObject({
      rotation: 180,
      width: 75,
      align: "left",
      flipH: true,
      flipV: true,
    });
    expect(withoutAttrs).toMatchObject({
      rotation: 0,
      width: 100,
      align: "center",
      flipH: false,
      flipV: false,
    });
    editor.destroy();
  });

  it("toggles flip-vertical on", async () => {
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /flip vertical/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: /flip vertical/i }));
    await waitFor(() => expect(currentAttrs(editor)?.flipV).toBe(true));
    editor.destroy();
  });

  it("closes the resize panel when the resize button is toggled again", async () => {
    const { editor, container } = mountEditor({ width: 50 });
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /resize/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: /resize/i }));
    await waitFor(() => expect(screen.getByText(/Width/)).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /resize/i }));
    await waitFor(() => expect(screen.queryByText(/Width/)).not.toBeInTheDocument());
    editor.destroy();
  });

  it("resets the (closed) resize panel when the node is deselected then reselected", async () => {
    const { editor, container } = mountEditor({ width: 50 });
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /resize/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: /resize/i }));
    await waitFor(() => expect(screen.getByText(/Width/)).toBeInTheDocument());

    // Deselect (moves the cursor into the trailing paragraph) — the effect
    // watching `selected` should close the resize panel and clear pinning.
    editor.commands.setTextSelection(editor.state.doc.content.size);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /rotate right/i })).not.toBeInTheDocument(),
    );

    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /resize/i })).toBeInTheDocument(),
    );
    expect(screen.queryByText(/Width/)).not.toBeInTheDocument();
    editor.destroy();
  });

  it("replace: falls back to the existing alt/caption when the picked image provides none", async () => {
    const user = userEvent.setup();
    const { editor, container } = mountEditor({ alt: "alt text", caption: "orig cap" });
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /replace image/i })).toBeInTheDocument(),
    );
    await user.click(screen.getByRole("button", { name: /replace image/i }));
    await waitFor(() => expect(screen.getByText("mock-select-no-meta")).toBeInTheDocument());
    await user.click(screen.getByText("mock-select-no-meta"));

    await waitFor(() => {
      const attrs = currentAttrs(editor);
      expect(attrs?.src).toBe("https://example.com/new.png");
      expect(attrs?.alt).toBe("alt text");
      expect(attrs?.caption).toBe("orig cap");
    });
    editor.destroy();
  });

  it("replace: uses the picked image's alt/caption when it provides them, overriding the existing ones", async () => {
    const user = userEvent.setup();
    const { editor, container } = mountEditor({ alt: "alt text", caption: "orig cap" });
    await waitFor(() => expect(container.querySelector("img")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /replace image/i })).toBeInTheDocument(),
    );
    await user.click(screen.getByRole("button", { name: /replace image/i }));
    await waitFor(() => expect(screen.getByText("mock-select-with-meta")).toBeInTheDocument());
    await user.click(screen.getByText("mock-select-with-meta"));

    await waitFor(() => {
      const attrs = currentAttrs(editor);
      expect(attrs?.src).toBe("https://example.com/new2.png");
      expect(attrs?.alt).toBe("picked alt");
      expect(attrs?.caption).toBe("picked caption");
    });
    editor.destroy();
  });
});
