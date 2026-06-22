import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import type { Extension } from "@codemirror/state";

// ─── Ink & Mist — CodeMirror Theme ────────────────────────────────────────────
// A bespoke editor theme that dissolves the old jarring `oneDark` block into the
// app's palette: a soft blue-tinted light surface and a GitHub-carbon dark one,
// both keyed to the indigo accent. Built only on @codemirror/* primitives so it
// adds no new dependencies.
// ─────────────────────────────────────────────────────────────────────────────

interface ThemeSpec {
  bg: string;
  fg: string;
  caret: string;
  selection: string;
  selectionMatch: string;
  gutterBg: string;
  gutterFg: string;
  activeLine: string;
  activeGutter: string;
  // syntax
  heading: string;
  accent: string;
  strong: string;
  emphasis: string;
  link: string;
  code: string;
  quote: string;
  marker: string; // markdown punctuation (#, **, -, >)
  muted: string;
}

const LIGHT: ThemeSpec = {
  bg: "#FAFBFF",
  fg: "#0B1529",
  caret: "#4F46E5",
  selection: "rgba(79,70,229,0.16)",
  selectionMatch: "rgba(79,70,229,0.20)",
  gutterBg: "#FAFBFF",
  gutterFg: "#9AA7C7",
  activeLine: "rgba(79,70,229,0.045)",
  activeGutter: "rgba(79,70,229,0.06)",
  heading: "#4338CA",
  accent: "#4F46E5",
  strong: "#0B1529",
  emphasis: "#3D5A8A",
  link: "#1E88E5",
  code: "#B3261E",
  quote: "#3D5A8A",
  marker: "rgba(79,70,229,0.55)",
  muted: "#7B88A8",
};

const DARK: ThemeSpec = {
  bg: "#0D1117",
  fg: "#E6EDF3",
  caret: "#A5B4FC",
  selection: "rgba(165,180,252,0.20)",
  selectionMatch: "rgba(165,180,252,0.24)",
  gutterBg: "#0D1117",
  gutterFg: "#586273",
  activeLine: "rgba(165,180,252,0.05)",
  activeGutter: "rgba(165,180,252,0.07)",
  heading: "#C7D2FE",
  accent: "#A5B4FC",
  strong: "#F0F3FA",
  emphasis: "#B6C2E0",
  link: "#79C0FF",
  code: "#F2B8B5",
  quote: "#8B949E",
  marker: "rgba(165,180,252,0.55)",
  muted: "#8B949E",
};

function buildTheme(s: ThemeSpec, dark: boolean): Extension {
  const view = EditorView.theme(
    {
      "&": {
        color: s.fg,
        backgroundColor: s.bg,
      },
      ".cm-content": {
        caretColor: s.caret,
        padding: "16px 0",
      },
      ".cm-cursor, .cm-dropCursor": { borderLeftColor: s.caret, borderLeftWidth: "2px" },
      "&.cm-focused .cm-cursor": { borderLeftColor: s.caret },
      "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
        backgroundColor: s.selection,
      },
      ".cm-selectionMatch": { backgroundColor: s.selectionMatch },
      ".cm-gutters": {
        backgroundColor: s.gutterBg,
        color: s.gutterFg,
        border: "none",
        paddingRight: "4px",
      },
      ".cm-activeLine": { backgroundColor: s.activeLine },
      ".cm-activeLineGutter": { backgroundColor: s.activeGutter, color: s.accent },
      ".cm-lineNumbers .cm-gutterElement": {
        padding: "0 8px 0 12px",
        fontSize: "12px",
      },
      ".cm-foldPlaceholder": {
        backgroundColor: "transparent",
        border: "none",
        color: s.muted,
      },
      ".cm-searchMatch": {
        backgroundColor: s.selection,
        outline: `1px solid ${s.accent}`,
      },
      ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: s.selectionMatch },
      ".cm-panels": { backgroundColor: s.bg, color: s.fg },
      ".cm-panels.cm-panels-bottom": { borderTop: `1px solid ${s.activeGutter}` },
      ".cm-textfield": {
        backgroundColor: dark ? "#161B22" : "#FFFFFF",
        border: `1px solid ${dark ? "#30363D" : "#DDE4F5"}`,
        borderRadius: "6px",
      },
      ".cm-button": {
        backgroundColor: dark ? "#161B22" : "#F0F4FF",
        backgroundImage: "none",
        border: `1px solid ${dark ? "#30363D" : "#DDE4F5"}`,
        borderRadius: "6px",
        color: s.fg,
      },
    },
    { dark }
  );

  const highlight = HighlightStyle.define([
    { tag: [t.heading, t.heading1, t.heading2, t.heading3, t.heading4], color: s.heading, fontWeight: "700" },
    { tag: t.strong, color: s.strong, fontWeight: "700" },
    { tag: t.emphasis, color: s.emphasis, fontStyle: "italic" },
    { tag: [t.link, t.url], color: s.link, textDecoration: "underline" },
    { tag: [t.monospace], color: s.code },
    { tag: t.quote, color: s.quote, fontStyle: "italic" },
    { tag: [t.processingInstruction, t.punctuation, t.meta], color: s.marker },
    { tag: t.list, color: s.accent },
    { tag: t.contentSeparator, color: s.marker, fontWeight: "700" },
    { tag: [t.comment], color: s.muted, fontStyle: "italic" },
    { tag: [t.atom, t.bool, t.number], color: s.link },
    { tag: [t.keyword, t.tagName], color: s.accent },
    { tag: [t.string], color: dark ? "#A6E3D3" : "#0F7B6C" },
  ]);

  return [view, syntaxHighlighting(highlight)];
}

const lightExt = buildTheme(LIGHT, false);
const darkExt = buildTheme(DARK, true);

/** Ink & Mist CodeMirror theme for the given palette mode. */
export const inkMistEditorTheme = (mode: "light" | "dark"): Extension =>
  mode === "dark" ? darkExt : lightExt;
