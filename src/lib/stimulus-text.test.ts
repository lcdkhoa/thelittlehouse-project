import { describe, expect, it } from "vitest";
import { stimulusToText } from "./stimulus-text";

describe("stimulusToText", () => {
  it("returns plain text with newlines unchanged (trimmed)", () => {
    expect(stimulusToText("  Line one\nLine two  ")).toBe("Line one\nLine two");
  });

  it("turns block closers into line breaks", () => {
    expect(stimulusToText("<p>A</p><p>B</p>")).toBe("A\nB");
  });

  it("turns every br spelling into a line break", () => {
    expect(stimulusToText("A<br>B<br/>C<BR />D")).toBe("A\nB\nC\nD");
  });

  it("removes inline tags and keeps their text", () => {
    expect(stimulusToText("<b>bold</b> text")).toBe("bold text");
  });

  it("drops script elements together with their content", () => {
    expect(stimulusToText("<script>alert(1)</script>Hi")).toBe("Hi");
  });

  it("drops style elements together with their content", () => {
    expect(stimulusToText("<style>p{}</style>Hi")).toBe("Hi");
  });

  it("drops an element with an event handler attribute", () => {
    expect(stimulusToText("<img src=x onerror=alert(1)>Hi")).toBe("Hi");
  });

  it("decodes the entities a plain-text editor produces", () => {
    expect(stimulusToText("&lt;b&gt; &amp; &quot;q&quot; &#39;s&#39;")).toBe(`<b> & "q" 's'`);
  });

  it("decodes &amp; last so a double-encoded entity stays literal text", () => {
    expect(stimulusToText("&amp;lt;")).toBe("&lt;");
  });

  it("keeps a plain-text inequality untouched", () => {
    expect(stimulusToText("Khi x<y và y>z thì")).toBe("Khi x<y và y>z thì");
  });

  it("keeps inequalities inside inline LaTeX untouched", () => {
    expect(stimulusToText("$x<y$ và $a>b$")).toBe("$x<y$ và $a>b$");
  });

  it("keeps a tag whose name is not a known HTML element", () => {
    expect(stimulusToText("<bold>x</bold>")).toBe("<bold>x</bold>");
  });

  it("matches known element names case-insensitively", () => {
    expect(stimulusToText("<P>A</P><Span class=x>B</Span>")).toBe("A\nB");
  });

  it("drops an svg element with an event handler and keeps its text", () => {
    expect(stimulusToText("<svg onload=alert(1)>Hi</svg>")).toBe("Hi");
  });

  it("keeps inline LaTeX delimiters untouched", () => {
    expect(stimulusToText("$x^2$")).toBe("$x^2$");
  });

  it("collapses runs of blank lines to one blank line", () => {
    expect(stimulusToText("A\n\n\n\n\nB")).toBe("A\n\nB");
  });

  it("returns an empty string for empty input", () => {
    expect(stimulusToText("")).toBe("");
  });

  it("keeps plain-text inequalities whose right side reads like a tag", () => {
    expect(stimulusToText("if a<b and c>d")).toBe("if a<b and c>d");
    expect(stimulusToText("Nếu p<q thì q>p")).toBe("Nếu p<q thì q>p");
    expect(stimulusToText("Khi x<a và a>b thì")).toBe("Khi x<a và a>b thì");
  });

  it("keeps an inequality inside inline LaTeX when the element name is known", () => {
    expect(stimulusToText("$a<b , c>d$")).toBe("$a<b , c>d$");
  });

  it("strips a tag whose quoted attribute value contains a greater-than sign", () => {
    expect(stimulusToText("<b title='a>b'>x</b>")).toBe("x");
  });

  it("strips a tag whose attributes span a line break", () => {
    expect(stimulusToText("<p\nclass=x>A</p>")).toBe("A");
  });

  it("turns a br with attributes into a line break", () => {
    expect(stimulusToText("A<br class=x>B")).toBe("A\nB");
  });

  it("finishes a pathological run of unclosed known-name openers quickly", () => {
    const started = performance.now();
    stimulusToText("<b ".repeat(6666));
    expect(performance.now() - started).toBeLessThan(50);
  });

  it.each([
    ["<script x", "<script x".repeat(2222)],
    ["<style a", "<style a".repeat(2500)],
    ["<!--", "<!--".repeat(5000)],
    ["<script>", "<script>".repeat(2500)],
  ])("strips a pathological run of %s in linear time", (_label, input) => {
    const started = performance.now();
    stimulusToText(input);
    expect(performance.now() - started).toBeLessThan(50);
  });

  it("strips a known tag with a valueless (boolean) attribute", () => {
    expect(stimulusToText("<td nowrap valign=top>Cell</td>")).toBe("Cell");
    expect(stimulusToText("<input disabled>")).toBe("");
  });

  it("strips a known tag whose unquoted attribute value contains an equals sign", () => {
    expect(stimulusToText("<a href=page.html?x=1>link</a>")).toBe("link");
  });

  it("keeps a plain-text run after a boolean attribute word that is not an attribute", () => {
    expect(stimulusToText("x <b open and y>z")).toBe("x <b open and y>z");
  });

  it("drops an unclosed script and everything after it", () => {
    expect(stimulusToText("Hi<script>alert(1)")).toBe("Hi");
  });

  it("drops an unclosed comment and everything after it", () => {
    expect(stimulusToText("A<!-- note")).toBe("A");
  });
});
