"use client";

import { mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, type NodeViewProps, ReactNodeViewRenderer } from "@tiptap/react";
import type { MathfieldElement } from "mathlive";
import { useEffect, useRef } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

// Configured once across all math-fields (idempotent).
let mathliveConfigured = false;

/**
 * NodeView for math nodes: mounts a MathLive `<math-field>` (visual,
 * Word-like equation editor) and two-way-binds its LaTeX to the node attr.
 * MathLive is dynamically imported (client-only, kept out of the player —
 * which renders the stored LaTeX with server-side KaTeX). Shared by the
 * inline + block math nodes; `extension.name` selects the variant.
 * See docs/editor-rich-content.md §6 Phase B.
 */
function MathView({ node, updateAttributes, selected, extension }: NodeViewProps) {
  const { t } = useTranslation();
  const display = extension.name === "mathBlock";
  const hostRef = useRef<HTMLSpanElement>(null);
  const fieldRef = useRef<MathfieldElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { MathfieldElement } = await import("mathlive");
      if (!mathliveConfigured) {
        // Self-hosted fonts (copied to /public/mathlive-fonts); no sounds.
        MathfieldElement.fontsDirectory = "/mathlive-fonts";
        MathfieldElement.soundsDirectory = null;
        mathliveConfigured = true;
      }
      if (cancelled || !hostRef.current || fieldRef.current) return;

      const mf = new MathfieldElement();
      mf.value = (node.attrs.latex as string) ?? "";
      mf.style.fontSize = display ? "1.25rem" : "1rem";
      mf.addEventListener("input", () => {
        if (fieldRef.current) updateAttributes({ latex: fieldRef.current.value });
      });
      hostRef.current.appendChild(mf);
      fieldRef.current = mf;
    })();

    return () => {
      cancelled = true;
      fieldRef.current?.remove();
      fieldRef.current = null;
    };
    // Mount-once: build the math-field a single time; latex sync handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reflect external latex changes (e.g. undo) back into the field.
  useEffect(() => {
    const mf = fieldRef.current;
    const latex = (node.attrs.latex as string) ?? "";
    if (mf && mf.value !== latex) mf.value = latex;
  }, [node.attrs.latex]);

  const empty = !((node.attrs.latex as string) ?? "").trim();

  return (
    <NodeViewWrapper
      as={display ? "div" : "span"}
      style={{
        display: display ? "block" : "inline-block",
        textAlign: display ? "center" : undefined,
        margin: display ? "12px 0" : undefined,
        verticalAlign: display ? undefined : "middle",
        outline: selected ? "2px solid #4F46E5" : "none",
        borderRadius: 8,
        padding: "2px 4px",
      }}
    >
      <span ref={hostRef} />
      {empty ? (
        <span style={{ color: "#9AA0C2", fontSize: 13, marginLeft: 4 }}>
          {t("editor.math.placeholder")}
        </span>
      ) : null}
    </NodeViewWrapper>
  );
}

/** Inline math (sits within a line of text). */
export const MathInline = Node.create({
  name: "mathInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { latex: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "span[data-math-inline]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, { "data-math-inline": HTMLAttributes.latex ?? "" }),
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MathView);
  },
});

/** Block (display) math — centered on its own line. */
export const MathBlock = Node.create({
  name: "mathBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return { latex: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "div[data-math-block]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-math-block": HTMLAttributes.latex ?? "" }),
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MathView);
  },
});
