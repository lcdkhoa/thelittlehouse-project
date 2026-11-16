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

const NAMES = KNOWN_HTML_ELEMENTS.join("|");

// One attribute, either:
//  - name=value. The name must start with a letter, "_" or ":"; the value is quoted (it may
//    hold "<" or ">") or a bare run with no space, quote, "<" or ">" (it may hold "=");
//  - or a boolean attribute from a fixed allowlist (e.g. "nowrap", "disabled").
// Anything else after the element name (e.g. "<b and c>") is not a tag, so it stays text.
const BOOLEAN_ATTRIBUTES =
  "nowrap|disabled|selected|checked|hidden|controls|open|readonly|multiple|reversed|async|defer|autoplay|loop|muted";
const ATTRIBUTE = `(?:\\s+[a-zA-Z_:][\\w:.-]*\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'<>]+)|\\s+(?:${BOOLEAN_ATTRIBUTES})\\b)`;

// A known element name (whole word), its attributes, then optional "/" and ">".
const KNOWN_TAG = new RegExp(`<\\/?(?:${NAMES})\\b${ATTRIBUTE}*\\s*\\/?>`, "gi");

// <br> with or without attributes or a self-closing slash.
const BR_TAG = new RegExp(`<br\\b${ATTRIBUTE}*\\s*\\/?>`, "gi");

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
    // 1. Line breaks: <br>, <br/>, <br class=x> in any case.
    .replace(BR_TAG, "\n")
    // 2. Closing block tags become line breaks.
    .replace(/<\/(p|div|li|h[1-6]|tr)\s*>/gi, "\n")
    // 3a. Script and style elements go with their content. An unclosed one consumes
    // the rest of the string, as a browser does. "[^<>]*" keeps each attempt linear.
    .replace(/<(script|style)\b[^<>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "")
    // 3b. Comments. An unclosed comment consumes the rest of the string.
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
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
