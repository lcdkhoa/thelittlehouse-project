"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { ContentStore } from "./stores/contentStore";

// React context carrying the per-instance ContentStore down to consumers
// (EditorStats, EditorPreview, EditorExport) without prop drilling.

const ContentStoreContext = createContext<ContentStore | null>(null);

export function ContentStoreProvider({
  store,
  children,
}: {
  store: ContentStore;
  children: ReactNode;
}) {
  return <ContentStoreContext.Provider value={store}>{children}</ContentStoreContext.Provider>;
}

export function useContentStore(): ContentStore {
  const store = useContext(ContentStoreContext);
  if (!store) {
    throw new Error("useContentStore must be used within a <ContentStoreProvider>");
  }
  return store;
}
