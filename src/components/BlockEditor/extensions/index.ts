import { Placeholder } from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import { TextAlign } from "@tiptap/extension-text-align";
import StarterKit from "@tiptap/starter-kit";
import type { Extensions } from "@tiptap/react";
import { CalloutNode } from "./CalloutNode";
import { ImageNode } from "./ImageNode";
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
    CalloutNode,
    ImageNode,
    VideoNode,
    Placeholder.configure({ placeholder }),
  ];
}
