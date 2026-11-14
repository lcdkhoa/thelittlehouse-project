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
import { CalloutNode } from "./CalloutNode";

/**
 * CalloutNode's NodeView shows a MUI type-picker only when the editor is
 * editable, and writing the picker updates the node's `type` attribute. We drive
 * a real editor (StarterKit supplies the doc/paragraph schema the callout's
 * `block+` content needs) and assert observable behaviour + the renderHTML
 * serialisation.
 */
function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={appTheme}>
      <LocaleProvider initialLocale="en">{children}</LocaleProvider>
    </ThemeProvider>
  );
}

function mountEditor(opts: { editable?: boolean; type?: string } = {}) {
  const editor = new Editor({
    editable: opts.editable ?? true,
    extensions: [StarterKit, CalloutNode],
    content: {
      type: "doc",
      content: [
        {
          type: "callout",
          attrs: { type: opts.type ?? "info" },
          content: [{ type: "paragraph", content: [{ type: "text", text: "Heads up" }] }],
        },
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

function calloutType(editor: Editor): unknown {
  let type: unknown;
  editor.state.doc.descendants((node) => {
    if (node.type.name === "callout") type = node.attrs.type;
  });
  return type;
}

describe("CalloutNode", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders the callout content and a type picker when editable", async () => {
    const { editor } = mountEditor();
    expect(await screen.findByText("Heads up")).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toBeInTheDocument();
    editor.destroy();
  });

  it("hides the type picker when the editor is read-only", async () => {
    const { editor } = mountEditor({ editable: false });
    expect(await screen.findByText("Heads up")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    editor.destroy();
  });

  it("labels the type picker and lists the translated types", async () => {
    const user = userEvent.setup();
    const { editor } = mountEditor();
    await screen.findByText("Heads up");

    const picker = screen.getByRole("combobox", { name: "Block type" });
    await user.click(picker);

    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Tip",
      "Note",
      "Warning",
      "Note",
      "Reminder",
    ]);
    editor.destroy();
  });

  it("updates the node's type attribute when a new type is picked", async () => {
    const user = userEvent.setup();
    const { editor } = mountEditor({ type: "info" });
    await screen.findByText("Heads up");
    expect(calloutType(editor)).toBe("info");

    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Warning" }));
    await waitFor(() => expect(calloutType(editor)).toBe("warning"));
    editor.destroy();
  });

  it("serialises to a div carrying data-callout with the type", () => {
    const { editor } = mountEditor({ type: "tip" });
    const html = editor.getHTML();
    expect(html).toContain('data-callout="tip"');
    editor.destroy();
  });
});
