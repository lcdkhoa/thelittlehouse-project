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
    // 3c. Every remaining tag. A tag starts with a letter or "/" followed by a letter,
    // so "a < b" in plain text survives.
    .replace(/<\/?[a-zA-Z][^>]*>/g, "");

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
