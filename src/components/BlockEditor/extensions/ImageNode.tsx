"use client";

import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import ContentImage from "@/components/content/ContentImage";

function ImageView({ node, selected }: NodeViewProps) {
  const { src, alt, caption } = node.attrs as { src: string; alt?: string; caption?: string };
  return (
    <NodeViewWrapper>
      <div
        contentEditable={false}
        style={{ outline: selected ? "2px solid #4F46E5" : "none", borderRadius: 12 }}
      >
        {src ? <ContentImage src={src} alt={alt} caption={caption} /> : null}
      </div>
    </NodeViewWrapper>
  );
}

/** Atomic image block with caption. Insert via `insertContent({type:"contentImage", attrs})`. */
export const ImageNode = Node.create({
  name: "contentImage",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: "" },
      alt: { default: "" },
      caption: { default: "" },
    };
  },
  parseHTML() {
    return [{ tag: "img[src]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["img", mergeAttributes(HTMLAttributes)];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});
