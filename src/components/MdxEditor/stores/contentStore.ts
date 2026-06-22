// ─── Content Store ────────────────────────────────────────────────────────────
// A tiny external store for the editor's MDX text. The document lives HERE (and
// in CodeMirror), NOT in React render-driving state — so typing never re-renders
// the MDXEditor tree. Consumers subscribe selectively via useSyncExternalStore
// (stats) or a debounced subscription (preview); the save button just reads
// `get()` on click.
//
// One store is created per editor instance (see contentStoreContext), so two
// editors on the same page never share text.
// ─────────────────────────────────────────────────────────────────────────────

export interface ContentStore {
  /** Current document text. */
  get: () => string;
  /** Replace the document text and notify subscribers (no-op if unchanged). */
  set: (next: string) => void;
  /** Subscribe to changes; returns an unsubscribe fn. */
  subscribe: (listener: () => void) => () => void;
}

export function createContentStore(initial: string): ContentStore {
  let value = initial;
  const listeners = new Set<() => void>();

  return {
    get: () => value,
    set: (next: string) => {
      if (next === value) return; // skip no-op updates → no wasted notify
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
