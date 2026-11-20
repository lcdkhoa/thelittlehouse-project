/**
 * Makes a user-supplied link target safe for `router.push` (D-460 H1, hardening wave 3).
 *
 * Returns the trimmed value only when it is a same-site path ("/..."). Anything else —
 * an absolute URL, a scheme, and in particular a protocol-relative "//host" or "/\host",
 * which a browser resolves to another origin — becomes null.
 */
export function safeInternalPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  // Browsers ignore control characters and whitespace inside a path, so test the
  // stripped form for the protocol-relative shapes.
  const cleaned = Array.from(trimmed)
    .filter((ch) => ch.charCodeAt(0) > 0x20 && ch.charCodeAt(0) !== 0x7f && !/\s/.test(ch))
    .join("");

  if (!cleaned.startsWith("/")) return null;
  // "//host" and "/\host" are protocol-relative: a browser treats both as another origin.
  if (cleaned[1] === "/" || cleaned[1] === "\\") return null;
  return trimmed;
}
