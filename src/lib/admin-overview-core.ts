export const ADMIN_SIGNAL_THRESHOLDS = {
  pendingOrderHours: 24,
  uploadStuckHours: 1,
  transcriptRunningMinutes: 30,
  transcriptFailedDays: 30,
  unverifiedDays: 3,
  paidPastExpiryDays: 1,
  impersonationHours: 24,
} as const;

export type SignalKey =
  | "paidPastExpiry"
  | "stalePendingOrders"
  | "uploadStuck"
  | "transcriptIssues"
  | "deviceOverLimit"
  | "impersonation24h"
  | "unverified"
  | "roleNotChosen"
  | "banned";

export const SIGNAL_ORDER: SignalKey[] = [
  "paidPastExpiry",
  "stalePendingOrders",
  "uploadStuck",
  "transcriptIssues",
  "deviceOverLimit",
  "impersonation24h",
  "unverified",
  "roleNotChosen",
  "banned",
];

export type SignalTone = "ok" | "warn" | "info";

export function signalTone(key: SignalKey, count: number): SignalTone {
  if (key === "banned") return "info";
  return count > 0 ? "warn" : "ok";
}
