import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { MathView, renderLatexToHtml } from "./renderLatex";

/**
 * `renderLatexToHtml` + `MathView` are the server-safe KaTeX bridge used by the
 * player. Tests exercise real KaTeX (it runs in jsdom) and assert the produced
 * markup, not that katex was "called".
 */

describe("renderLatexToHtml", () => {
  it("produces KaTeX HTML for a valid formula", () => {
    const html = renderLatexToHtml("x^2");
    expect(html).toContain("katex");
    // htmlAndMathml output includes a MathML mirror for accessibility.
    expect(html).toContain("math");
  });

  it("renders invalid LaTeX as an inline error string rather than throwing", () => {
    expect(() => renderLatexToHtml("\\frac")).not.toThrow();
    expect(renderLatexToHtml("\\frac")).toContain("katex-error");
  });

  it("treats a null/empty latex as an empty render (no throw)", () => {
    // The `latex ?? ""` guard means a nullish input is safe.
    expect(() => renderLatexToHtml(null as unknown as string)).not.toThrow();
    expect(renderLatexToHtml("")).toContain("katex");
  });

  it("display mode differs from inline mode for the same formula", () => {
    const inline = renderLatexToHtml("\\sum_{i=1}^{n} i", false);
    const block = renderLatexToHtml("\\sum_{i=1}^{n} i", true);
    // displayMode toggles KaTeX's `katex-display` wrapper class.
    expect(block).toContain("katex-display");
    expect(inline).not.toContain("katex-display");
  });

  it("supports the \\ce{} chemistry macro (mhchem side-effect import)", () => {
    expect(() => renderLatexToHtml("\\ce{H2O}")).not.toThrow();
    const html = renderLatexToHtml("\\ce{H2O}");
    expect(html).toContain("katex");
    expect(html).not.toContain("katex-error");
  });
});

describe("MathView", () => {
  it("renders inline math in an rc-math-inline span", () => {
    const { container } = render(<MathView latex="a+b" />);
    const span = container.querySelector(".rc-math.rc-math-inline");
    expect(span).toBeTruthy();
    expect(container.querySelector(".katex")).toBeTruthy();
  });

  it("renders block math in a centered rc-math-block span", () => {
    const { container } = render(<MathView latex="a+b" display />);
    const span = container.querySelector<HTMLSpanElement>(".rc-math.rc-math-block");
    expect(span).toBeTruthy();
    expect(span!.style.display).toBe("block");
    expect(container.querySelector(".rc-math-inline")).toBeNull();
  });
});
