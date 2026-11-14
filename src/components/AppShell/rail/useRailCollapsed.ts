"use client";

import { useCallback, useEffect, useState } from "react";
import { type RailState, serializeRailCookie } from "./rail-cookie";

export function useRailCollapsed(opts: { initial: RailState; forceCollapsed: boolean }): {
  collapsed: boolean;
  toggle: () => void;
} {
  const { initial, forceCollapsed } = opts;
  const [persisted, setPersisted] = useState<boolean>(initial === "collapsed");
  const [tempCollapsed, setTempCollapsed] = useState<boolean | null>(null);

  useEffect(() => {
    setTempCollapsed(null);
  }, [forceCollapsed]);

  const collapsed = forceCollapsed ? (tempCollapsed ?? true) : persisted;

  const toggle = useCallback(() => {
    if (forceCollapsed) {
      setTempCollapsed((prev) => !(prev ?? true));
      return;
    }
    setPersisted((prev) => {
      const next = !prev;
      if (typeof document !== "undefined") {
        document.cookie = serializeRailCookie(next ? "collapsed" : "expanded");
      }
      return next;
    });
  }, [forceCollapsed]);

  return { collapsed, toggle };
}
