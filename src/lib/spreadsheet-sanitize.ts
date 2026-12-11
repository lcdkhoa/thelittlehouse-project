/**
 * Sanitize cell text against formula injection (CWE-1236, OWASP list:
 * `=`, `+`, `-`, `@`, tab, CR). An .xlsx string cell never evaluates as a
 * formula, but a teacher can re-save the sheet as CSV — the leading quote keeps
 * the value inert there too. The text itself is kept as-is (no trim).
 */
export function sanitizeExcelText(val: string | null | undefined): string {
  if (!val) return "";
  const text = String(val);
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}
