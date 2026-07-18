import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { appTheme } from "@/styles/theme";
import { VideoNode } from "./VideoNode";

/**
 * VideoNode is an atomic block whose NodeView embeds VideoEmbed only when it
 * carries a url, and outlines itself when selected. We drive a real editor and
 * assert the embed presence/absence + the renderHTML serialisation.
 */
function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={appTheme}>
      <LocaleProvider initialLocale="en">{children}</LocaleProvider>
    </ThemeProvider>
  );
}

function mountEditor(attrs: Record<string, unknown> = {}) {
  const editor = new Editor({
    extensions: [StarterKit, VideoNode],
    content: {
      type: "doc",
      content: [
        { type: "videoEmbed", attrs: { url: "https://youtu.be/abc123", ...attrs } },
        // Trailing paragraph so the atom isn't the only selectable position.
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

describe("VideoNode", () => {
  afterEach(() => vi.restoreAllMocks());

  it("embeds the video player when a url is present", async () => {
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.querySelector("iframe")).toBeInTheDocument());
    expect((container.querySelector("iframe") as HTMLIFrameElement).src).toContain("/embed/abc123");
    editor.destroy();
  });

  it("renders no embed when the url is empty", async () => {
    const { editor, container } = mountEditor({ url: "" });
    // The node still mounts (NodeViewWrapper), but there is no player inside it.
    await waitFor(() => expect(container.querySelector(".ProseMirror")).toBeInTheDocument());
    expect(container.querySelector("iframe")).not.toBeInTheDocument();
    expect(container.querySelector("video")).not.toBeInTheDocument();
    editor.destroy();
  });

  it("outlines the block when it is node-selected", async () => {
    const { editor, container } = mountEditor();
    await waitFor(() => expect(container.querySelector("iframe")).toBeInTheDocument());
    editor.commands.setNodeSelection(0);
    await waitFor(() => expect(container.innerHTML).toContain("outline: 2px solid"));
    editor.destroy();
  });

  it("serialises to a div carrying data-video with the url", () => {
    const { editor } = mountEditor();
    expect(editor.getHTML()).toContain('data-video="https://youtu.be/abc123"');
    editor.destroy();
  });
});
