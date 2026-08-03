/**
 * Parse an optional numeric amount from a text field.
 * Empty or 0 → null: the UI hint "leave blank if unlimited / not applicable"
 * means typing 0 is the same intent as leaving blank (D-317 / form-error epic).
 */
export function optionalAmountOrNull(raw: string): number | null {
  const s = raw.trim();
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n === 0) return null;
  return n;
}
