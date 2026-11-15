"use client";

import { createContext, useContext, type JSX, type ReactNode } from "react";

const ShellNavContext = createContext<string | null>(null);

export function ShellNavProvider({
  activeLabelKey,
  children,
}: {
  activeLabelKey: string | null;
  children: ReactNode;
}): JSX.Element {
  return <ShellNavContext.Provider value={activeLabelKey}>{children}</ShellNavContext.Provider>;
}

export function useShellActiveLabelKey(): string | null {
  return useContext(ShellNavContext);
}
