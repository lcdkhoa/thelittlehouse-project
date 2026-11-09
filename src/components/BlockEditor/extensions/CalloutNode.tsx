"use client";

import { Node, mergeAttributes } from "@tiptap/core";
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
import { MenuItem, Select } from "@mui/material";
import Callout, { type CalloutType } from "@/components/content/Callout";
import { useTranslation } from "@/contexts/LocaleContext";

const TYPES: CalloutType[] = ["tip", "info", "warning", "note", "reminder"];

function CalloutView({ node, updateAttributes, editor }: NodeViewProps) {
  const { t } = useTranslation();
  const type = (node.attrs.type ?? "info") as CalloutType;
  return (
    <NodeViewWrapper>
      <div style={{ position: "relative" }}>
        {editor.isEditable ? (
          <div
            contentEditable={false}
            style={{ position: "absolute", top: 8, right: 8, zIndex: 1 }}
          >
            <Select
              size="small"
              value={type}
              onChange={(e) => updateAttributes({ type: e.target.value })}
              inputProps={{ "aria-label": t("content.callout.typeLabel") }}
              sx={{ fontSize: "var(--lh-text-xs)", "& .MuiSelect-select": { py: 0.25, px: 1 } }}
            >
              {TYPES.map((option) => (
                <MenuItem key={option} value={option} sx={{ fontSize: "var(--lh-text-xs)" }}>
                  {t(`content.callout.${option}`)}
                </MenuItem>
              ))}
            </Select>
          </div>
        ) : null}
        <Callout type={type}>
          <NodeViewContent />
        </Callout>
      </div>
    </NodeViewWrapper>
  );
}

/** Block container with a `type`; holds rich content. */
export const CalloutNode = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return { type: { default: "info" } };
  },
  parseHTML() {
    return [{ tag: "div[data-callout]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-callout": HTMLAttributes.type ?? "info" }),
      0,
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CalloutView);
  },
});
