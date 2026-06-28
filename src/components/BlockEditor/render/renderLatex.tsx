import katex from "katex";
// Side-effect import: registers the \ce{} chemistry macro on the katex instance.
import "katex/contrib/mhchem";

/**
 * Render a LaTeX string to KaTeX HTML. Server-safe (no "use client") so the
 * course player and quiz render math during SSR — the heavy MathLive *input*
 * widget never reaches the player. See docs/editor-rich-content.md §3.
 *
 * `throwOnError:false` renders invalid LaTeX as an inline error string instead
 * of throwing; `trust:false` disables \href/\includegraphics escape hatches.
 * Requires `katex/dist/katex.min.css` to be loaded on the page (global import
 * in the root layout).
 */
export function renderLatexToHtml(latex: string, display = false): string {
  return katex.renderToString(latex ?? "", {
    displayMode: display,
    throwOnError: false,
    trust: false,
    strict: "ignore",
    output: "htmlAndMathml",
  });
}

/** Server component: renders a stored LaTeX string as inline or block math. */
export function MathView({ latex, display = false }: { latex: string; display?: boolean }) {
  const html = renderLatexToHtml(latex, display);
  if (display) {
    return (
      <span
        className="rc-math rc-math-block"
        style={{ display: "block", textAlign: "center", margin: "16px 0", overflowX: "auto" }}
        // KaTeX output is sanitized math markup (trust:false); not user HTML.
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }
  return <span className="rc-math rc-math-inline" dangerouslySetInnerHTML={{ __html: html }} />;
}
