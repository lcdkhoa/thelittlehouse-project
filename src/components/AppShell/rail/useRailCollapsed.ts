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
    const next = !persisted;
    setPersisted(next);
    if (typeof document !== "undefined") {
      document.cookie = serializeRailCookie(next ? "collapsed" : "expanded");
    }
  }, [forceCollapsed, persisted]);

  return { collapsed, toggle };
}
