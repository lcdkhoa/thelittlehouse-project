/**
 * Makes a user-supplied link target safe for an `href` (D-455 F2).
 *
 * Returns the trimmed value when it is a same-site path, a fragment, or an absolute
 * URL with an allowed scheme. Anything else becomes "#", so a `javascript:` or `data:`
 * link can never reach the DOM.
 */
const ALLOWED_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

export function safeHref(value: unknown): string {
  if (typeof value !== "string") return "#";
  const trimmed = value.trim();
  // Browsers ignore control characters and whitespace inside a scheme, so test the
  // stripped form for the relative shapes.
  const cleaned = Array.from(trimmed)
    .filter((ch) => ch.charCodeAt(0) > 0x20 && ch.charCodeAt(0) !== 0x7f && !/\s/.test(ch))
    .join("");

  if (cleaned.startsWith("/")) {
    // "//host" and "/\host" are protocol-relative: a browser treats both as another origin.
    return cleaned.startsWith("//") || cleaned.startsWith("/\\") ? "#" : trimmed;
  }
  if (cleaned.startsWith("#")) return trimmed;

  try {
    const { protocol } = new URL(trimmed);
    return ALLOWED_PROTOCOLS.has(protocol) ? trimmed : "#";
  } catch {
    return "#";
  }
}
