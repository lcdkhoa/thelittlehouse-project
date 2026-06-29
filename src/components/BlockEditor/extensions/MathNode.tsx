"use client";

import { mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, type NodeViewProps, ReactNodeViewRenderer } from "@tiptap/react";
import type { MathfieldElement } from "mathlive";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import MathStructureToolbar from "../richText/MathStructureToolbar";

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
  const [focused, setFocused] = useState(!node.attrs.latex);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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
      if (cancelled || !hostRef.current || fieldRef.current) return;      const mf = new MathfieldElement();
      mf.value = (node.attrs.latex as string) ?? "";
      mf.style.fontSize = "1rem";
      mf.style.minWidth = "24px";
      // Word-style input: no on-screen virtual keyboard — structures come from
      // the floating toolbar below; physical typing (/, ^, \sqrt …) still works.
      // See docs/editor-rich-content.md (D B1). (`menuItems` is set after mount.)
      mf.mathVirtualKeyboardPolicy = "manual";
      mf.addEventListener("input", () => {
        if (fieldRef.current) updateAttributes({ latex: fieldRef.current.value });
      });
      // Show/hide the structure toolbar with the field's focus. A short grace
      // period on blur keeps it up while the user clicks a toolbar button
      // (whose mousedown also preventDefaults to retain field focus).
      mf.addEventListener("focusin", () => {
        if (blurTimer.current) clearTimeout(blurTimer.current);
        setFocused(true);
      });
      mf.addEventListener("focusout", () => {
        if (blurTimer.current) clearTimeout(blurTimer.current);
        blurTimer.current = setTimeout(() => setFocused(false), 200);
      });
      hostRef.current.appendChild(mf);
      // Remove the corner menu (☰) — requires the field to be mounted first.
      mf.menuItems = [];
      fieldRef.current = mf;

      // Autofocus when newly created (latex is empty)
      if (!node.attrs.latex) {
        setTimeout(() => {
          mf.focus();
        }, 150);
      }
    })();

    return () => {
      cancelled = true;
      if (blurTimer.current) clearTimeout(blurTimer.current);
      fieldRef.current?.remove();
      fieldRef.current = null;
    };
    // Mount-once: build the math-field a single time; latex sync handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const insertStructure = useCallback((latex: string) => {
    const mf = fieldRef.current;
    if (!mf) return;
    mf.focus();
    // `#?` tokens become editable placeholders; selectionMode jumps to the first.
    mf.insert(latex, { selectionMode: "placeholder", focus: true });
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
        position: "relative",
        display: display ? "flex" : "inline-flex",
        alignItems: "center",
        justifyContent: display ? "center" : "flex-start",
        margin: display ? "12px 0" : undefined,
        verticalAlign: display ? undefined : "middle",
        backgroundColor: "#FFFFFF",
        border: focused ? "1px solid #4F46E5" : "1px solid #E2E8F0",
        boxShadow: focused ? "0 0 0 2px rgba(79, 70, 229, 0.2)" : "none",
        outline: selected && !focused ? "2px solid #4F46E5" : "none",
        borderRadius: 6,
        padding: "4px 8px",
        transition: "border-color 120ms, box-shadow 120ms",
      }}
    >
      {focused ? (
        <span
          contentEditable={false}
          style={{
            position: "absolute",
            bottom: "100%",
            left: 0,
            marginBottom: 6,
            zIndex: 30,
            textAlign: "left",
            transform: "translateY(calc(100% - 74px))",
          }}
        >
          <MathStructureToolbar onInsert={insertStructure} />
        </span>
      ) : null}
      <span ref={hostRef} style={{ display: "inline-flex", alignItems: "center" }} />
      {empty ? (
        <span
          contentEditable={false}
          style={{
            color: "#9AA0C2",
            fontSize: 13,
            marginLeft: 4,
            pointerEvents: "none",
            userSelect: "none",
          }}
        >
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
