/**
 * An author-supplied link that a browser will follow (D-457 H2). Zod's `.url()` accepts
 * any scheme (`javascript:`, `data:`), so every URL field that becomes an `href` or a
 * `src` goes through this instead.
 *
 * Lives on its own — no Node imports, no `server-only` — so client components can share
 * the same check.
 */
export function isHttpUrl(v: string): boolean {
  try {
    const { protocol } = new URL(v);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}
