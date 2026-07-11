import { Fragment, type ReactNode } from "react";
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
 * Render a plain-text run, turning authored newlines (the teacher's Enter key
 * in quiz prompts/options) into `<br/>` so line breaks survive HTML's default
 * whitespace collapsing. Multiple spaces are still collapsed — only Enter is
 * honored (see Decision Log D-175).
 */
function withBreaks(s: string, keyBase: number): ReactNode {
  if (!s.includes("\n")) return s;
  return s.split("\n").map((line, i) => (
    <Fragment key={`${keyBase}-${i}`}>
      {i > 0 ? <br /> : null}
      {line}
    </Fragment>
  ));
}

/**
 * Render a plain string with inline LaTeX spans (KaTeX). Isomorphic — usable in
 * the server-rendered player and the client quiz editor preview. Non-math text
 * passes through untouched; invalid LaTeX shows KaTeX's inline error.
 */
export default function MathText({ text }: { text: string | null | undefined }) {
  if (!text) return null;
  if (!text.includes("$")) return <>{withBreaks(text, 0)}</>;

  const src = text.split("\\$").join(ESC);
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  MATH_RE.lastIndex = 0;
  let m: RegExpExecArray | null = MATH_RE.exec(src);
  while (m !== null) {
    if (m.index > last) {
      const k = key++;
      nodes.push(<span key={k}>{withBreaks(restore(src.slice(last, m.index)), k)}</span>);
    }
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
  if (last < src.length) {
    const k = key++;
    nodes.push(<span key={k}>{withBreaks(restore(src.slice(last)), k)}</span>);
  }
  return <>{nodes}</>;
}
