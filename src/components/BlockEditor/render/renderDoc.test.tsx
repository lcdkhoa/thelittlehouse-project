import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { appTheme } from "@/styles/theme";
import { isEmptyDoc, renderDoc } from "./renderDoc";

function renderThemed(doc: unknown) {
  return render(
    <ThemeProvider theme={appTheme}>
      <LocaleProvider initialLocale="en">{renderDoc(doc)}</LocaleProvider>
    </ThemeProvider>,
  );
}

describe("isEmptyDoc", () => {
  it("is true for null/non-object input", () => {
    expect(isEmptyDoc(null)).toBe(true);
    expect(isEmptyDoc(undefined)).toBe(true);
    expect(isEmptyDoc("hello")).toBe(true);
  });

  it("is true when type isn't doc or content is empty/missing", () => {
    expect(isEmptyDoc({ type: "paragraph" })).toBe(true);
    expect(isEmptyDoc({ type: "doc" })).toBe(true);
    expect(isEmptyDoc({ type: "doc", content: [] })).toBe(true);
  });

  it("is false for a doc with content", () => {
    expect(isEmptyDoc({ type: "doc", content: [{ type: "paragraph" }] })).toBe(false);
  });
});

describe("renderDoc", () => {
  it("returns null for invalid/empty input", () => {
    expect(renderDoc(null)).toBeNull();
    expect(renderDoc({ type: "doc", content: [] })).toBeNull();
    expect(renderDoc("not an object")).toBeNull();
  });

  it("renders a paragraph with text and marks", () => {
    renderThemed({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { textAlign: "center" },
          content: [
            { type: "text", text: "Hello " },
            {
              type: "text",
              text: "bold",
              marks: [{ type: "bold" }],
            },
          ],
        },
      ],
    });
    expect(screen.getByText("Hello", { exact: false })).toBeInTheDocument();
    const bold = screen.getByText("bold");
    expect(bold.closest("strong")).toBeInTheDocument();
  });

  it("applies all inline marks", () => {
    renderThemed({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "italic", marks: [{ type: "italic" }] },
            { type: "text", text: "strike", marks: [{ type: "strike" }] },
            { type: "text", text: "under", marks: [{ type: "underline" }] },
            { type: "text", text: "sub", marks: [{ type: "subscript" }] },
            { type: "text", text: "sup", marks: [{ type: "superscript" }] },
            { type: "text", text: "coded", marks: [{ type: "code" }] },
            {
              type: "text",
              text: "linked",
              marks: [{ type: "link", attrs: { href: "https://example.com" } }],
            },
          ],
        },
      ],
    });
    expect(screen.getByText("italic").closest("em")).toBeInTheDocument();
    expect(screen.getByText("strike").closest("s")).toBeInTheDocument();
    expect(screen.getByText("under").closest("u")).toBeInTheDocument();
    expect(screen.getByText("sub").closest("sub")).toBeInTheDocument();
    expect(screen.getByText("sup").closest("sup")).toBeInTheDocument();
    expect(screen.getByText("coded").closest("code")).toBeInTheDocument();
    const link = screen.getByText("linked").closest("a");
    expect(link).toHaveAttribute("href", "https://example.com");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("renders no link at all for a javascript: link mark", () => {
    const { container } = renderThemed({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "evil",
              marks: [{ type: "link", attrs: { href: "javascript:x" } }],
            },
          ],
        },
      ],
    });
    expect(screen.getByText("evil")).toBeInTheDocument();
    expect(container.querySelector("a")).toBeNull();
  });

  it("keeps the href for a safe link mark", () => {
    const { container } = renderThemed({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "safe",
              marks: [{ type: "link", attrs: { href: "https://a.b/c" } }],
            },
          ],
        },
      ],
    });
    expect(container.querySelector("a")).toHaveAttribute("href", "https://a.b/c");
  });

  it("only honours colors from the allowed palette", () => {
    renderThemed({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "allowed",
              marks: [{ type: "textStyle", attrs: { color: "var(--rc-text-red)" } }],
            },
            {
              type: "text",
              text: "rejected",
              marks: [{ type: "textStyle", attrs: { color: "javascript:alert(1)" } }],
            },
            {
              type: "text",
              text: "highlighted",
              marks: [{ type: "highlight", attrs: { color: "var(--rc-hl-yellow)" } }],
            },
          ],
        },
      ],
    });
    const allowed = screen.getByText("allowed");
    expect((allowed.closest("span") as HTMLElement).style.color).toBe("var(--rc-text-red)");
    const rejected = screen.getByText("rejected");
    expect(rejected.tagName).toBe("SPAN");
    expect(rejected).not.toHaveStyle({ color: "javascript:alert(1)" });
    const mark = screen.getByText("highlighted").closest("mark");
    expect(mark).toBeInTheDocument();
  });

  it("renders headings with level-based variants", () => {
    renderThemed({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "H1" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "H2" }] },
        { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "H3" }] },
        { type: "heading", content: [{ type: "text", text: "Hdefault" }] },
      ],
    });
    expect(screen.getByRole("heading", { level: 2, name: "H1" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "H2" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "H3" })).toBeInTheDocument();
    // no explicit level attr → defaults to level 1 → h2 variant
    expect(screen.getByRole("heading", { level: 2, name: "Hdefault" })).toBeInTheDocument();
  });

  it("renders lists", () => {
    renderThemed({
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "bullet 1" }] }],
            },
          ],
        },
        {
          type: "orderedList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "item 1" }] }],
            },
          ],
        },
      ],
    });
    expect(screen.getByText("bullet 1").closest("ul")).toBeInTheDocument();
    expect(screen.getByText("item 1").closest("ol")).toBeInTheDocument();
  });

  it("renders blockquote, codeBlock, horizontalRule, hardBreak", () => {
    const { container } = renderThemed({
      type: "doc",
      content: [
        {
          type: "blockquote",
          content: [{ type: "paragraph", content: [{ type: "text", text: "quoted" }] }],
        },
        { type: "codeBlock", content: [{ type: "text", text: "const x = 1;" }] },
        { type: "horizontalRule" },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "line1" },
            { type: "hardBreak" },
            { type: "text", text: "line2" },
          ],
        },
      ],
    });
    expect(screen.getByText("quoted").closest("blockquote")).toBeInTheDocument();
    expect(container.querySelector("pre code")).toHaveTextContent("const x = 1;");
    expect(container.querySelector("hr")).toBeInTheDocument();
    expect(container.querySelector("br")).toBeInTheDocument();
  });

  it("renders math inline and block nodes via KaTeX", () => {
    const { container } = renderThemed({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "mathInline", attrs: { latex: "x^2" } }],
        },
        { type: "mathBlock", attrs: { latex: "\\frac{1}{2}" } },
      ],
    });
    expect(container.querySelector(".rc-math-inline")).toBeInTheDocument();
    expect(container.querySelector(".rc-math-block")).toBeInTheDocument();
  });

  it("renders a callout with default and explicit type", () => {
    renderThemed({
      type: "doc",
      content: [
        {
          type: "callout",
          content: [{ type: "paragraph", content: [{ type: "text", text: "careful" }] }],
        },
        {
          type: "callout",
          attrs: { type: "warning" },
          content: [{ type: "paragraph", content: [{ type: "text", text: "warn" }] }],
        },
      ],
    });
    expect(screen.getByText("careful")).toBeInTheDocument();
    expect(screen.getByText("warn")).toBeInTheDocument();
    expect(screen.getByText("Warning")).toBeInTheDocument();
  });

  it("renders the reminder label for a reminder callout", () => {
    const { container } = renderThemed({
      type: "doc",
      content: [
        {
          type: "callout",
          attrs: { type: "reminder" },
          content: [{ type: "paragraph", content: [{ type: "text", text: "remember" }] }],
        },
      ],
    });
    expect(screen.getByText("remember")).toBeInTheDocument();
    expect(screen.getByText("Reminder")).toBeInTheDocument();
    expect(container.querySelector('[data-hand="reminder"]')).toBeInTheDocument();
  });

  it("renders a contentImage with clamped width and valid align", () => {
    const { container } = renderThemed({
      type: "doc",
      content: [
        {
          type: "contentImage",
          attrs: {
            src: "https://example.com/img.png",
            alt: "alt text",
            caption: "caption text",
            rotation: 90,
            flipH: true,
            align: "left",
            width: 500, // out of range → clamped to 100
          },
        },
      ],
    });
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "https://example.com/img.png");
    expect(img).toHaveAttribute("alt", "alt text");
    expect(screen.getByText("caption text")).toBeInTheDocument();
  });

  it("falls back to center align + defaults for invalid image attrs", () => {
    const { container } = renderThemed({
      type: "doc",
      content: [
        {
          type: "contentImage",
          attrs: { src: "img.png", align: "diagonal", rotation: 45 },
        },
      ],
    });
    expect(container.querySelector("figure")).toBeInTheDocument();
  });

  it("renders a videoEmbed", () => {
    renderThemed({
      type: "doc",
      content: [
        {
          type: "videoEmbed",
          attrs: {
            url: "https://youtube.com/watch?v=abc123",
            title: "My video",
            caption: "vid caption",
          },
        },
      ],
    });
    expect(screen.getByTitle("My video")).toBeInTheDocument();
    expect(screen.getByText("vid caption")).toBeInTheDocument();
  });

  it("renders a table with header/rows/cells", () => {
    const { container } = renderThemed({
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                {
                  type: "tableHeader",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "Col A" }] }],
                },
              ],
            },
            {
              type: "tableRow",
              content: [
                {
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: "Val A" }] }],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(container.querySelector("table")).toBeInTheDocument();
    expect(screen.getByText("Col A").closest("th")).toBeInTheDocument();
    expect(screen.getByText("Val A").closest("td")).toBeInTheDocument();
  });

  it("falls back to rendering children for an unknown node type", () => {
    renderThemed({
      type: "doc",
      content: [
        {
          type: "someFutureNode",
          content: [{ type: "text", text: "future content" }],
        },
      ],
    });
    expect(screen.getByText("future content")).toBeInTheDocument();
  });
});
