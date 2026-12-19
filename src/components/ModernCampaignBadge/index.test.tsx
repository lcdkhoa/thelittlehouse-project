import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { renderWithProviders, screen } from "../../../test/render";
import ModernCampaignBadge from "./index";

/**
 * ModernCampaignBadge (D-160) — name + discount label, plus a live urgency countdown
 * when `endsAt` is a future time. The countdown is hydration-safe (renders only
 * after mount) so we drive real time with fake timers and assert what the buyer
 * reads: "Ends in {days}d {clock}" vs "Ends in {clock}", and nothing once expired.
 */
const NOW = new Date("2026-07-18T12:00:00.000Z").getTime();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("<ModernCampaignBadge />", () => {
  it("always shows the campaign name + discount label", () => {
    renderWithProviders(<ModernCampaignBadge name="Hè 2026" label="−20%" />);
    expect(screen.getByText("Hè 2026")).toBeInTheDocument();
    expect(screen.getByText("−20%")).toBeInTheDocument();
  });

  it("shows no countdown when endsAt is absent", () => {
    renderWithProviders(<ModernCampaignBadge name="Hè 2026" label="−20%" />);
    expect(screen.queryByText(/Ends in/)).not.toBeInTheDocument();
  });

  it("renders a days + clock countdown for an end more than a day away", () => {
    // 2 days, 3h 4m 5s from NOW.
    const endsAt = new Date(NOW + ((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000).toISOString();
    renderWithProviders(<ModernCampaignBadge name="Hè 2026" label="−20%" endsAt={endsAt} />);
    // The countdown line only paints after the mount effect sets `now`.
    expect(screen.getByText("Ends in 2d 03:04:05")).toBeInTheDocument();
  });

  it("renders a clock-only countdown when under a day remains", () => {
    const endsAt = new Date(NOW + (1 * 3600 + 2 * 60 + 3) * 1000).toISOString();
    renderWithProviders(<ModernCampaignBadge name="Hè 2026" label="−20%" endsAt={endsAt} />);
    expect(screen.getByText("Ends in 01:02:03")).toBeInTheDocument();
  });

  it("shows no countdown once the campaign has ended", () => {
    const endsAt = new Date(NOW - 1000).toISOString(); // already past
    renderWithProviders(<ModernCampaignBadge name="Hè 2026" label="−20%" endsAt={endsAt} />);
    expect(screen.queryByText(/Ends in/)).not.toBeInTheDocument();
  });

  it("ticks the countdown down as time advances", () => {
    const endsAt = new Date(NOW + 5000).toISOString();
    renderWithProviders(<ModernCampaignBadge name="Hè 2026" label="−20%" endsAt={endsAt} />);
    expect(screen.getByText("Ends in 00:00:05")).toBeInTheDocument();
    // The 1s interval re-renders via setState — flush it under act().
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByText("Ends in 00:00:02")).toBeInTheDocument();
  });
});
