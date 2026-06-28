import type { ReactNode } from "react";
import { renderLatexToHtml } from "./renderLatex";

// Inline-LaTeX delimiters for plain-string fields (quiz prompts/options/
// explanations): `$$…$$` = display/block, `$…$` = inline. A literal dollar is
// written `\$`. Display is tried first via the alternation. See
// docs/editor-rich-content.md §6 Phase C.
const MATH_RE = /\$\$([\s\S]+?)\$\$|\$([^\n]+?)\$/g;
// Sentinel standing in for an escaped `\$` while we scan (a control char that
// will not occur in authored text).
const ESC = String.fromCharCode(0);

/** True when the string contains at least one `$` (cheap pre-check). */
export function hasMath(s: string | null | undefined): boolean {
  return !!s && s.includes("$");
}

function restore(s: string): string {
  return s.split(ESC).join("$");
}

/**
 * Render a plain string with inline LaTeX spans (KaTeX). Isomorphic — usable in
 * the server-rendered player and the client quiz editor preview. Non-math text
 * passes through untouched; invalid LaTeX shows KaTeX's inline error.
 */
export default function MathText({ text }: { text: string | null | undefined }) {
  if (!text) return null;
  if (!text.includes("$")) return <>{text}</>;

  const src = text.split("\\$").join(ESC);
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  MATH_RE.lastIndex = 0;
  let m: RegExpExecArray | null = MATH_RE.exec(src);
  while (m !== null) {
    if (m.index > last) nodes.push(<span key={key++}>{restore(src.slice(last, m.index))}</span>);
    const display = m[1] !== undefined;
    const latex = (m[1] ?? m[2] ?? "").trim();
    nodes.push(
      <span
        key={key++}
        className={display ? "rc-math rc-math-block" : "rc-math rc-math-inline"}
        style={display ? { display: "inline-block", margin: "0 4px" } : undefined}
        dangerouslySetInnerHTML={{ __html: renderLatexToHtml(latex, display) }}
      />,
    );
    last = m.index + m[0].length;
    m = MATH_RE.exec(src);
  }
  if (last < src.length) nodes.push(<span key={key++}>{restore(src.slice(last))}</span>);
  return <>{nodes}</>;
}
