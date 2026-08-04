import { Color } from "@tiptap/extension-color";
import { Highlight } from "@tiptap/extension-highlight";
import { Placeholder } from "@tiptap/extension-placeholder";
import { Subscript } from "@tiptap/extension-subscript";
import { Superscript } from "@tiptap/extension-superscript";
import { TableKit } from "@tiptap/extension-table";
import { TextAlign } from "@tiptap/extension-text-align";
import { TextStyle } from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";
import type { Extensions } from "@tiptap/react";
import { CalloutNode } from "./CalloutNode";
import { EmbedNode } from "./EmbedNode";
import { ImageNode } from "./ImageNode";
import { MathBlock, MathInline } from "./MathNode";
import { VideoNode } from "./VideoNode";

/**
 * The Tiptap schema for lesson content. The stored document (ProseMirror JSON)
 * is rendered in the player by the standalone renderer in ../render/renderDoc —
 * keep the two in sync when adding node types. See docs/learning-platform-redesign.md §3.
 */
export function buildExtensions(placeholder = "Bắt đầu viết nội dung bài học…"): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
    }),
    TextAlign.configure({
      types: ["heading", "paragraph"],
      alignments: ["left", "center", "right"],
    }),
    TableKit.configure({ table: { resizable: true } }),
    // Inline styling marks. TextStyle must precede Color (Color writes the
    // textStyle mark's `color` attr). Highlight is multicolor (curated palette).
    // The toolbar constrains color/highlight to the dark-mode-safe var palette
    // in richText/palette.ts; the renderer mirrors these marks (renderDoc).
    TextStyle,
    Color,
    Highlight.configure({ multicolor: true }),
    Subscript,
    Superscript,
    CalloutNode,
    ImageNode,
    VideoNode,
    EmbedNode,
    // Math nodes (MathLive input → LaTeX; rendered with KaTeX in renderDoc).
    MathInline,
    MathBlock,
    Placeholder.configure({ placeholder }),
  ];
}
