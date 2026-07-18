import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import MathText, { hasMath } from "./MathText";

/**
 * MathText is the one plain-string → inline-LaTeX renderer for every learner-facing
 * quiz field (D-186 — a raw `{text}` was the bug). These tests assert the OBSERVABLE
 * output: KaTeX markup (`.katex`) appears where math is authored, and the surrounding
 * plain text is preserved verbatim. Real KaTeX runs in jsdom (no mock), matching how
 * sibling quiz tests assert `.rc-math` presence.
 */

describe("hasMath", () => {
  it("is true only when a `$` is present", () => {
    expect(hasMath("a $x$ b")).toBe(true);
    expect(hasMath("plain text")).toBe(false);
    expect(hasMath("")).toBe(false);
    expect(hasMath(null)).toBe(false);
    expect(hasMath(undefined)).toBe(false);
  });
});

describe("MathText — empty / plain", () => {
  it("renders nothing for null/undefined/empty", () => {
    const { container: c1 } = render(<MathText text={null} />);
    expect(c1).toBeEmptyDOMElement();
    const { container: c2 } = render(<MathText text={undefined} />);
    expect(c2).toBeEmptyDOMElement();
    const { container: c3 } = render(<MathText text="" />);
    expect(c3).toBeEmptyDOMElement();
  });

  it("passes plain text through untouched, with no math markup", () => {
    const { container } = render(<MathText text="Just plain words" />);
    expect(container.textContent).toBe("Just plain words");
    expect(container.querySelector(".rc-math")).toBeNull();
    expect(container.querySelector(".katex")).toBeNull();
  });
});

describe("MathText — inline math ($…$)", () => {
  it("renders authored $x^2$ as KaTeX, never as the raw literal", () => {
    const { container } = render(<MathText text="$x^2$" />);
    const math = container.querySelector(".rc-math.rc-math-inline");
    expect(math).toBeTruthy();
    // KaTeX actually produced math markup (not just an empty span).
    expect(container.querySelector(".katex")).toBeTruthy();
    // The literal delimiters are gone from the visible text.
    expect(container.textContent).not.toContain("$x^2$");
  });

  it("preserves the plain text on BOTH sides of an inline formula", () => {
    const { container } = render(<MathText text="before $a+b$ after" />);
    expect(container.textContent).toContain("before ");
    expect(container.textContent).toContain(" after");
    expect(container.querySelector(".rc-math-inline")).toBeTruthy();
  });

  it("renders multiple inline formulas in one string", () => {
    const { container } = render(<MathText text="$a$ and $b$ and $c$" />);
    expect(container.querySelectorAll(".rc-math-inline")).toHaveLength(3);
    expect(container.textContent).toContain(" and ");
  });
});

describe("MathText — block math ($$…$$)", () => {
  it("renders $$…$$ as a block formula (rc-math-block), not inline", () => {
    const { container } = render(<MathText text={"$$\\int_0^1 x\\,dx$$"} />);
    expect(container.querySelector(".rc-math.rc-math-block")).toBeTruthy();
    expect(container.querySelector(".rc-math-inline")).toBeNull();
    expect(container.querySelector(".katex")).toBeTruthy();
  });
});

describe("MathText — escaping and line breaks", () => {
  it("treats an escaped `\\$` as a literal dollar, not a math delimiter", () => {
    const { container } = render(<MathText text={"cost is \\$5 today"} />);
    // No math was rendered — the whole run is plain text with a literal $.
    expect(container.querySelector(".rc-math")).toBeNull();
    expect(container.textContent).toBe("cost is $5 today");
  });

  it("turns authored newlines into <br/> in plain runs (D-175)", () => {
    const { container } = render(<MathText text={"line one\nline two"} />);
    expect(container.querySelector("br")).toBeTruthy();
    expect(container.textContent).toContain("line one");
    expect(container.textContent).toContain("line two");
  });

  it("keeps a <br/> in the plain text that trails a formula", () => {
    const { container } = render(<MathText text={"$x$\nnext line"} />);
    expect(container.querySelector(".rc-math-inline")).toBeTruthy();
    expect(container.querySelector("br")).toBeTruthy();
    expect(container.textContent).toContain("next line");
  });
});

describe("MathText — invalid LaTeX", () => {
  it("shows KaTeX's inline error instead of throwing", () => {
    // `\frac` with no arguments is invalid; throwOnError:false renders an error node.
    const { container } = render(<MathText text={"$\\frac$"} />);
    expect(container.querySelector(".rc-math")).toBeTruthy();
    expect(container.querySelector(".katex-error")).toBeTruthy();
  });
});
