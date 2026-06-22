"use client";

import { useEffect, useState } from "react";

interface ContentListState<T> {
  data: T[];
  loading: boolean;
  error: string | null;
}

/**
 * Fetches a content list from a CRUD API endpoint (`/api/learning`).
 *
 * Expects the shared `{ success, data }` envelope. Returns the rows, a loading
 * flag, and any error message for the page to render.
 */
export function useContentList<T>(endpoint: string): ContentListState<T> {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(endpoint);
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error || "Failed to load content");
        }
        if (active) setData(json.data as T[]);
      } catch (err) {
        if (active) setError((err as Error).message || "Failed to load content");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [endpoint]);

  return { data, loading, error };
}
