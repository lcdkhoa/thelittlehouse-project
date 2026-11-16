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

  it("keeps inline LaTeX delimiters untouched", () => {
    expect(stimulusToText("$x^2$")).toBe("$x^2$");
  });

  it("collapses runs of blank lines to one blank line", () => {
    expect(stimulusToText("A\n\n\n\n\nB")).toBe("A\n\nB");
  });

  it("returns an empty string for empty input", () => {
    expect(stimulusToText("")).toBe("");
  });
});
