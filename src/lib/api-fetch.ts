"use client";

import { classifyApiError, type ApiErrorBody, type ParsedApiError } from "./api-error";

export type { ApiErrorBody, ParsedApiError };
export { classifyApiError };

/**
 * Client fetch wrapper. On a 403 FEATURE_LOCKED response it dispatches a
 * "feature-locked" event that EntitlementProvider listens for, so the upgrade
 * modal appears even when the UI didn't pre-gate the action. Otherwise behaves
 * exactly like fetch. Use for any client call to a requireFeature-guarded API.
 *
 * Form-error wire parsing lives in `classifyApiError` / `readApiError` so every
 * form shares one envelope reader without changing FEATURE_LOCKED behaviour.
 */
export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init);
  if (res.status === 403) {
    const data = await res
      .clone()
      .json()
      .catch(() => null);
    if (data && data.code === "FEATURE_LOCKED") {
      window.dispatchEvent(
        new CustomEvent("feature-locked", {
          detail: {
            feature: data.feature,
            requiredPlan: data.requiredPlan ?? null,
            limit: data.limit ?? null,
            current: data.current ?? null,
          },
        }),
      );
    }
  }
  return res;
}

/** Parse a failed Response into the 3-tier form-error model (one shared reader). */
export async function readApiError(res: Response): Promise<ParsedApiError> {
  const body = await res
    .clone()
    .json()
    .catch(() => null);
  return classifyApiError(res.status, body);
}
