"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type FavoriteType = "tools" | "blogs" | "learning";

const STORAGE_KEY: Record<FavoriteType, string> = {
  tools: "favoriteTools",
  blogs: "favoriteBlogs",
  learning: "favoriteLearning",
};

/**
 * Abstract hook for managing favorites (tools / blogs).
 * Reads and writes to localStorage, dispatches a "storage" event
 * so sibling components can sync.
 *
 * Future-ready: swap localStorage with an API call when auth is added.
 */
export function useFavorites(type: FavoriteType) {
  const [favorites, setFavorites] = useState<string[]>([]);
  const isLocalChange = useRef(false);

  const load = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY[type]);
      setFavorites(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      setFavorites([]);
    }
  }, [type]);

  useEffect(() => {
    load();
    window.addEventListener("storage", load);
    return () => window.removeEventListener("storage", load);
  }, [load]);

  const toggle = useCallback((id: string) => {
    isLocalChange.current = true;
    setFavorites((prev) => (prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id]));
  }, []);

  // Sync to localStorage and notify other instances when favorites change locally
  useEffect(() => {
    if (isLocalChange.current) {
      if (typeof window !== "undefined") {
        localStorage.setItem(STORAGE_KEY[type], JSON.stringify(favorites));
        window.dispatchEvent(new Event("storage"));
      }
      isLocalChange.current = false;
    }
  }, [favorites, type]);

  const isFavorite = useCallback((id: string) => favorites.includes(id), [favorites]);

  return { favorites, toggle, isFavorite };
}
