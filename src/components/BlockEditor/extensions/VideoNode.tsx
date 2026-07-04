"use client";

import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import VideoEmbed from "@/components/content/VideoEmbed";
import { tokens } from "@/styles/color";

function VideoView({ node, selected }: NodeViewProps) {
  const { url, title, caption } = node.attrs as { url: string; title?: string; caption?: string };
  return (
    <NodeViewWrapper>
      <div
        contentEditable={false}
        style={{
          outline: selected ? `2px solid ${tokens.primary[600]}` : "none",
          borderRadius: 12,
        }}
      >
        {url ? <VideoEmbed url={url} title={title} caption={caption} /> : null}
      </div>
    </NodeViewWrapper>
  );
}

/** Atomic video block (YouTube/Vimeo/direct). Insert via insertContent. */
export const VideoNode = Node.create({
  name: "videoEmbed",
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
    return [{ tag: "div[data-video]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-video": HTMLAttributes.url ?? "" })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(VideoView);
  },
});
