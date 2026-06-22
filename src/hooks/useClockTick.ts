/**
 * useClockTick — returns live time string "HH:MM:SS", refreshed every second.
 */
"use client";

import { useEffect, useState } from "react";

function formatTime(date: Date): string {
  return date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export interface UseClockReturn {
  timeStr: string;
  dateStr: string;
}

export function useClockTick(): UseClockReturn {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    // Initial set (avoids SSR hydration mismatch)
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!now) return { timeStr: "--:--:--", dateStr: "" };

  return {
    timeStr: formatTime(now),
    dateStr: formatDate(now),
  };
}
