"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { ContentStore } from "../stores/contentStore";

/**
 * useContentSnapshot — subscribe to the live content.
 *
 * Re-renders the calling component on every change, so use it ONLY in tiny leaf
 * components (e.g. the word/char counter). `getServerSnapshot` mirrors `get` to
 * avoid SSR hydration mismatches.
 */
export function useContentSnapshot(store: ContentStore): string {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

/**
 * useDebouncedContent — subscribe to the content but only surface a new value
 * after `delay` ms of idle. Keeps heavy consumers (the MDX preview pipeline)
 * off the keystroke-critical path. Cannot be expressed via useSyncExternalStore
 * (which fires on every change), so it uses an effect + timer.
 */
export function useDebouncedContent(store: ContentStore, delay = 450): string {
  const [debounced, setDebounced] = useState(store.get);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const onChange = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setDebounced(store.get()), delay);
    };
    // Sync once on mount in case the value changed before subscribing.
    setDebounced(store.get());
    const unsubscribe = store.subscribe(onChange);
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [store, delay]);

  return debounced;
}
