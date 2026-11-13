import { describe, expect, it } from "vitest";

import { ADMIN_SIGNAL_THRESHOLDS, SIGNAL_ORDER, signalTone } from "@/lib/admin-overview-core";

describe("signalTone", () => {
  it("banned is always info", () => {
    expect(signalTone("banned", 0)).toBe("info");
    expect(signalTone("banned", 9)).toBe("info");
  });

  it("zero is ok", () => {
    expect(signalTone("paidPastExpiry", 0)).toBe("ok");
    expect(signalTone("stalePendingOrders", 0)).toBe("ok");
  });

  it("positive is warn", () => {
    expect(signalTone("paidPastExpiry", 1)).toBe("warn");
    expect(signalTone("roleNotChosen", 3)).toBe("warn");
  });
});

it("SIGNAL_ORDER lists the nine keys in order", () => {
  expect(SIGNAL_ORDER).toEqual([
    "paidPastExpiry",
    "stalePendingOrders",
    "uploadStuck",
    "transcriptIssues",
    "deviceOverLimit",
    "impersonation24h",
    "unverified",
    "roleNotChosen",
    "banned",
  ]);
});

it("thresholds match the documented values", () => {
  expect(ADMIN_SIGNAL_THRESHOLDS).toEqual({
    pendingOrderHours: 24,
    uploadStuckHours: 1,
    transcriptRunningMinutes: 30,
    transcriptFailedDays: 30,
    unverifiedDays: 3,
    paidPastExpiryDays: 1,
    impersonationHours: 24,
  });
});
