/**
 * Parse an optional numeric amount from a text field.
 * Empty or 0 → null: the UI hint "leave blank if unlimited / not applicable"
 * means typing 0 is the same intent as leaving blank (D-317 / form-error epic).
 *
 * Non-numeric input returns NaN — callers must treat that as a field error,
 * never silently coerce it to "unlimited".
 */
export function optionalAmountOrNull(raw: string): number | null {
  const s = raw.trim();
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return Number.NaN;
  if (n === 0) return null;
  return n;
}

/** True when optionalAmountOrNull produced a non-finite value (garbage input). */
export function isInvalidOptionalAmount(value: number | null): boolean {
  return value !== null && !Number.isFinite(value);
}
