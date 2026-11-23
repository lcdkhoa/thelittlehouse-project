export type DiscussionFieldKind = "TEXT" | "NUMBER";
export type DiscussionField = { id: string; label: string; kind: DiscussionFieldKind };
export type DiscussionFieldValues = Record<string, string | number>;

export const MAX_DISCUSSION_FIELDS = 8;
export const MAX_FIELD_TEXT = 2000;
export const MAX_FIELD_NUMBER = 9999;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Tolerant reader for the Json column: malformed entries are dropped; non-array ⇒ []. */
export function parseDiscussionFields(raw: unknown): DiscussionField[] {
  if (!Array.isArray(raw)) return [];

  const fields: DiscussionField[] = [];
  const seen = new Set<string>();

  for (const entry of raw) {
    if (!isPlainObject(entry)) continue;
    const id = entry.id;
    const label = entry.label;
    const kind = entry.kind;
    if (typeof id !== "string" || id.trim().length === 0) continue;
    if (typeof label !== "string") continue;
    if (kind !== "TEXT" && kind !== "NUMBER") continue;
    if (seen.has(id)) continue;
    seen.add(id);
    fields.push({ id, label, kind });
  }

  return fields;
}

/** Tolerant reader for DiscussionMessage.fields: non-object ⇒ null; keeps string/number values. */
export function parseFieldValues(raw: unknown): DiscussionFieldValues | null {
  if (!isPlainObject(raw)) return null;

  const values: DiscussionFieldValues = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string" || (typeof value === "number" && Number.isFinite(value))) {
      values[key] = value;
    }
  }
  return values;
}

export function validateFieldValues(
  fields: DiscussionField[],
  raw: unknown,
): { ok: true; values: DiscussionFieldValues } | { ok: false; fieldId: string; error: string } {
  const firstFieldId = fields[0]?.id ?? "";
  if (!isPlainObject(raw)) {
    return { ok: false, fieldId: firstFieldId, error: "errors.discussionField.required" };
  }

  const values: DiscussionFieldValues = {};
  for (const field of fields) {
    const rawValue = raw[field.id];
    if (field.kind === "TEXT") {
      if (typeof rawValue !== "string") {
        return { ok: false, fieldId: field.id, error: "errors.discussionField.required" };
      }
      const value = rawValue.trim();
      if (value.length === 0) {
        return { ok: false, fieldId: field.id, error: "errors.discussionField.required" };
      }
      if (value.length > MAX_FIELD_TEXT) {
        return { ok: false, fieldId: field.id, error: "errors.discussionField.tooLong" };
      }
      values[field.id] = value;
      continue;
    }

    if (rawValue === undefined || rawValue === null) {
      return { ok: false, fieldId: field.id, error: "errors.discussionField.required" };
    }
    if (typeof rawValue === "string" && rawValue.trim().length === 0) {
      return { ok: false, fieldId: field.id, error: "errors.discussionField.required" };
    }
    // Plain digits only: "0x10", "1e3", "+5" and "5.0" are not integers.
    if (typeof rawValue === "string" && !/^\d+$/.test(rawValue.trim())) {
      return { ok: false, fieldId: field.id, error: "errors.discussionField.notInteger" };
    }
    const numeric =
      typeof rawValue === "number"
        ? rawValue
        : typeof rawValue === "string"
          ? Number(rawValue.trim())
          : Number.NaN;
    if (!Number.isInteger(numeric)) {
      return { ok: false, fieldId: field.id, error: "errors.discussionField.notInteger" };
    }
    if (numeric < 0 || numeric > MAX_FIELD_NUMBER) {
      return { ok: false, fieldId: field.id, error: "errors.discussionField.outOfRange" };
    }
    values[field.id] = numeric;
  }

  return { ok: true, values };
}

export function buildBodyFromFields(
  fields: DiscussionField[],
  values: DiscussionFieldValues,
): string {
  const lines: string[] = [];
  for (const field of fields) {
    const value = values[field.id];
    if (value === undefined) continue;
    lines.push(`${field.label}: ${value}`);
  }
  return lines.join("\n");
}

export function removedFieldIdsWithAnswers(
  oldFields: DiscussionField[],
  newFields: DiscussionField[],
  answeredIds: Set<string>,
): string[] {
  const newIds = new Set(newFields.map((field) => field.id));
  const removed: string[] = [];
  for (const field of oldFields) {
    if (!newIds.has(field.id) && answeredIds.has(field.id)) {
      removed.push(field.id);
    }
  }
  return removed;
}
