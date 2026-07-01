"use client";

/**
 * Client fetch wrapper. On a 403 FEATURE_LOCKED response it dispatches a
 * "feature-locked" event that EntitlementProvider listens for, so the upgrade
 * modal appears even when the UI didn't pre-gate the action. Otherwise behaves
 * exactly like fetch. Use for any client call to a requireFeature-guarded API.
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
