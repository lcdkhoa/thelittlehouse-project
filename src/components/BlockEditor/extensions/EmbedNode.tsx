"use client";

import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import ExternalEmbed from "@/components/content/ExternalEmbed";

function EmbedView({ node, selected }: NodeViewProps) {
  const { url, title, caption } = node.attrs as { url: string; title?: string; caption?: string };
  return (
    <NodeViewWrapper>
      <div
        contentEditable={false}
        style={{
          outline: selected ? "2px solid var(--mui-palette-primary-600)" : "none",
          borderRadius: 12,
        }}
      >
        {url ? <ExternalEmbed url={url} title={title} caption={caption} /> : null}
      </div>
    </NodeViewWrapper>
  );
}

/**
 * Khối nhúng nội dung ngoài (atom). Chèn qua insertContent từ Toolbar.
 *
 * Render qua CHÍNH ExternalEmbed mà renderDoc dùng — đừng bao giờ tách đôi
 * renderer, đó là lớp bug D-213 (giáo viên preview thấy đủ, học sinh thấy trống).
 */
export const EmbedNode = Node.create({
  name: "externalEmbed",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      url: { default: "" },
      title: { default: "" },
      caption: { default: "" },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-embed]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-embed": HTMLAttributes.url ?? "" })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(EmbedView);
  },
});
