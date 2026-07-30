import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import type { UsageSummary } from "@/lib/usage-metering";
import UsagePanel from "./UsagePanel";

const base = (over: Partial<UsageSummary> = {}): UsageSummary => ({
  seats: { used: 12, limit: 60, pct: 20 },
  perClassLimit: 60,
  periodLearners: 3,
  bonusSeats: 0,
  bonusExpiresAt: null,
  bandwidthGb: { used: 1.2, limit: 50, pct: 2 },
  storageMb: { used: 100, limit: 5000, pct: 2 },
  period: "2026-07",
  ...over,
});

describe("UsagePanel", () => {
  it("shows seats / per-class / period learners — not the old 30-day hint", () => {
    renderWithProviders(<UsagePanel initial={base()} />, { locale: "en" });
    expect(screen.getByText(/Seats in use/i)).toBeInTheDocument();
    expect(screen.getByText(/Per-class cap/i)).toBeInTheDocument();
    expect(screen.getByText(/Learners this billing period/i)).toBeInTheDocument();
    expect(screen.queryByText(/last 30 days/i)).not.toBeInTheDocument();
    expect(screen.getByText(/display only/i)).toBeInTheDocument();
  });

  it("shows bonus line when bonus is alive", () => {
    renderWithProviders(
      <UsagePanel
        initial={base({
          seats: { used: 12, limit: 100, pct: 12 },
          bonusSeats: 40,
          bonusExpiresAt: new Date("2099-09-30T00:00:00Z"),
        })}
      />,
      { locale: "en" },
    );
    expect(screen.getByText(/40.*exception/i)).toBeInTheDocument();
  });

  it("hides bonus line when bonus has expired (limit already excludes it)", () => {
    renderWithProviders(
      <UsagePanel
        initial={base({
          bonusSeats: 40,
          bonusExpiresAt: new Date("2020-01-01T00:00:00Z"),
        })}
      />,
      { locale: "en" },
    );
    expect(screen.queryByText(/\+\d+ \(exception/i)).not.toBeInTheDocument();
  });
});
