/**
 * HTML element names stripped as tags (D-455 F1, amended after review of Task 1).
 * Any other `<name …>` stays as text, so plain-text inequalities ("x<y and y>z")
 * and inline LaTeX ("$x<y$") survive.
 */
const KNOWN_HTML_ELEMENTS = [
  "a",
  "abbr",
  "address",
  "article",
  "aside",
  "audio",
  "b",
  "bdi",
  "bdo",
  "big",
  "blockquote",
  "body",
  "br",
  "button",
  "canvas",
  "caption",
  "center",
  "cite",
  "code",
  "col",
  "colgroup",
  "dd",
  "del",
  "details",
  "dfn",
  "dialog",
  "div",
  "dl",
  "dt",
  "em",
  "embed",
  "fieldset",
  "figcaption",
  "figure",
  "font",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "head",
  "header",
  "hr",
  "html",
  "i",
  "iframe",
  "img",
  "input",
  "ins",
  "kbd",
  "label",
  "legend",
  "li",
  "link",
  "main",
  "mark",
  "math",
  "meta",
  "nav",
  "noscript",
  "object",
  "ol",
  "optgroup",
  "option",
  "output",
  "p",
  "param",
  "picture",
  "pre",
  "q",
  "s",
  "samp",
  "section",
  "select",
  "small",
  "source",
  "span",
  "strike",
  "strong",
  "sub",
  "summary",
  "sup",
  "svg",
  "table",
  "tbody",
  "td",
  "template",
  "textarea",
  "tfoot",
  "th",
  "thead",
  "time",
  "title",
  "tr",
  "track",
  "tt",
  "u",
  "ul",
  "var",
  "video",
  "wbr",
];

// A known name, then whitespace, "/" or ">" — so "<bold>" and "<y và" do not match.
const KNOWN_TAG = new RegExp(`<\\/?(?:${KNOWN_HTML_ELEMENTS.join("|")})(?=[\\s/>])[^>]*>`, "gi");

/**
 * Converts a GROUP question's stimulus into plain text (D-455 F1).
 *
 * The teacher types the stimulus as plain text and previews it as text, so the
 * learner must see the same thing. A stored string that carries HTML (JSON
 * import, old rows) degrades to readable text here. The result is NEVER
 * injected as HTML: the caller renders it through MathText, which escapes it.
 */
export function stimulusToText(input: string): string {
  let text = input
    // 1. Line breaks: <br>, <br/>, <br /> in any case.
    .replace(/<br\s*\/?>/gi, "\n")
    // 2. Closing block tags become line breaks.
    .replace(/<\/(p|div|li|h[1-6]|tr)\s*>/gi, "\n")
    // 3a. Script and style elements go with their content.
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    // 3b. Comments.
    .replace(/<!--[\s\S]*?-->/g, "")
    // 3c. Opening and closing tags of known HTML elements only.
    .replace(KNOWN_TAG, "");

  // 4. Entities. &amp; is decoded last so "&amp;lt;" becomes the text "&lt;".
  text = text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

  // 5. Three or more newlines collapse to two; surrounding whitespace is trimmed.
  return text.replace(/\n{3,}/g, "\n\n").trim();
}
