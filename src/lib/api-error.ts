/**
 * Shared client-side classification of the form-error wire format produced by
 * handleApiError. One place to decide tier 1 / 2 / 3 so forms don't each parse
 * the envelope differently.
 */

export type ApiErrorBody = {
  success?: false;
  error: string;
  field?: string;
  fields?: Record<string, string>;
  code?: string;
  details?: unknown;
  feature?: string;
  requiredPlan?: unknown;
  limit?: number | null;
  current?: number | null;
};

export type ParsedApiError = {
  tier: 1 | 2 | 3;
  error: string;
  field?: string;
  fields?: Record<string, string>;
  code?: string;
  details?: unknown;
  status: number;
};

function isApiErrorBody(body: unknown): body is ApiErrorBody {
  return (
    !!body && typeof body === "object" && typeof (body as { error?: unknown }).error === "string"
  );
}

/**
 * Route a status + body into the 3-tier model:
 *  - tier 1: has `field` or `fields` (paint inputs; no toast)
 *  - tier 2: business / auth / FEATURE_LOCKED without a field (form banner)
 *  - tier 3: 5xx or unparseable body (system toast)
 */
export function classifyApiError(status: number, body: unknown): ParsedApiError {
  if (!isApiErrorBody(body)) {
    return { tier: 3, error: "errors.generic", status };
  }

  if (status >= 500) {
    return {
      tier: 3,
      error: body.error || "errors.generic",
      code: body.code,
      details: body.details,
      status,
    };
  }

  const hasFields = body.fields && Object.keys(body.fields).length > 0;
  const hasField = typeof body.field === "string" && body.field.length > 0;

  if (hasFields || hasField) {
    return {
      tier: 1,
      error: body.error,
      field: hasField ? body.field : undefined,
      fields: hasFields ? body.fields : undefined,
      code: body.code,
      details: body.details,
      status,
    };
  }

  return {
    tier: 2,
    error: body.error,
    code: body.code,
    details: body.details,
    status,
  };
}
