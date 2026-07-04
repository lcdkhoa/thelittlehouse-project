/**
 * Tiny client-side fetch helper for our JSON API envelope ({ success, data } /
 * { success, error }). Returns `data` on success; throws Error(message) otherwise.
 * Mirrors the inline `api()` helpers used across the teach editor — shared so the
 * Phase 13 classroom managers don't each re-declare it.
 */
export async function apiClient<T = unknown>(
  path: string,
  method: string = "GET",
  body?: unknown,
): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) throw new Error(json.error ?? "");
  return json.data as T;
}
