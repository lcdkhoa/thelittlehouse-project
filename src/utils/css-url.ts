/**
 * A stored image URL, safe to use as a CSS `background-image` (D-460 H2).
 *
 * `coverImage` / `bgImage` are author data, and interpolating them into
 * `url(${value})` UNQUOTED lets a crafted value close the `url(` and add
 * declarations of its own — `https://x.test/a.png);position:fixed;inset:0`
 * turns a public catalog card into a fixed overlay. Quoting the value and
 * escaping backslash and double quote keeps it one url token; refusing
 * anything that is not http(s) keeps `javascript:` / `data:` out of the
 * stylesheet.
 *
 * Lives on its own — no Node imports, no `server-only` — so client components
 * can share it. Returns null when the value cannot be used, so callers fall
 * back to their "no image" branch.
 */
import { isHttpUrl } from "@/utils/http-url";

export function cssUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // A control character would terminate the CSS string literal; a real URL
  // never carries one.
  const v = value.trim().replace(/[\n\r\f]/g, "");
  if (!isHttpUrl(v)) return null;
  // Backslash first: escaping the quotes afterwards must not double them.
  const escaped = v.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `url("${escaped}")`;
}
