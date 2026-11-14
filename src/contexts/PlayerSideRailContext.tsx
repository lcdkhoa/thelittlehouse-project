"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

export type SideRailTab = "notes" | "transcript" | "files" | "hints";

export interface PlayerSideRailContextValue {
  open: boolean;
  tab: SideRailTab;
  setOpen: (open: boolean) => void;
  setTab: (tab: SideRailTab) => void;
  openTab: (tab: SideRailTab) => void;
  toggleTab: (tab: SideRailTab) => void;
  close: () => void;
}

const PlayerSideRailContext = createContext<PlayerSideRailContextValue | null>(null);

export function PlayerSideRailProvider({
  children,
  defaultTab = "notes",
  defaultOpen = false,
}: {
  children: ReactNode;
  defaultTab?: SideRailTab;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [tab, setTab] = useState<SideRailTab>(defaultTab);

  const value = useMemo<PlayerSideRailContextValue>(
    () => ({
      open,
      tab,
      setOpen,
      setTab,
      openTab: (nextTab: SideRailTab) => {
        setTab(nextTab);
        setOpen(true);
      },
      toggleTab: (targetTab: SideRailTab) => {
        if (open && tab === targetTab) {
          setOpen(false);
        } else {
          setTab(targetTab);
          setOpen(true);
        }
      },
      close: () => setOpen(false),
    }),
    [open, tab],
  );

  return <PlayerSideRailContext.Provider value={value}>{children}</PlayerSideRailContext.Provider>;
}

export function usePlayerSideRail(): PlayerSideRailContextValue | null {
  return useContext(PlayerSideRailContext);
}
