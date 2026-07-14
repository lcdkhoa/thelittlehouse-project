import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import SubscriptionStatusCard from "./SubscriptionStatusCard";

const iso = (daysFromNow: number) => new Date(Date.now() + daysFromNow * 86_400_000).toISOString();

describe("SubscriptionStatusCard", () => {
  it("shows the plan, days remaining, and both dates when active", () => {
    renderWithProviders(
      <SubscriptionStatusCard tier="ultra" tierStartedAt={iso(-43)} tierExpiresAt={iso(47)} />,
      { locale: "en" },
    );

    expect(screen.getByText("ULTRA")).toBeInTheDocument();
    expect(screen.getByText("ACTIVE")).toBeInTheDocument();
    // Ceil, not floor: a plan that runs for another 47 days reads as 47, not 46.
    expect(screen.getByText("47 days remaining")).toBeInTheDocument();
    expect(screen.getByText(/^Started /)).toBeInTheDocument();
    expect(screen.getByText(/^Expires /)).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("switches to the expiring state at 7 days or fewer", () => {
    renderWithProviders(
      <SubscriptionStatusCard tier="premium" tierStartedAt={iso(-25)} tierExpiresAt={iso(5)} />,
      { locale: "en" },
    );

    expect(screen.getByText("EXPIRING SOON")).toBeInTheDocument();
    expect(screen.getByText("Renew now")).toBeInTheDocument();
  });

  it("renders free with no meter and no dates", () => {
    renderWithProviders(
      <SubscriptionStatusCard tier="free" tierStartedAt={null} tierExpiresAt={null} />,
      { locale: "en" },
    );

    expect(screen.getByText("FREE")).toBeInTheDocument(); // the plan name
    expect(screen.getByText("FREE PLAN")).toBeInTheDocument(); // the status chip
    expect(screen.getByText("No time limit.")).toBeInTheDocument();
    expect(screen.getByText("Upgrade Now")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("omits the bar and the start date when the start is unknown (legacy row)", () => {
    renderWithProviders(
      <SubscriptionStatusCard tier="ultra" tierStartedAt={null} tierExpiresAt={iso(20)} />,
      { locale: "en" },
    );

    expect(screen.getByText("20 days remaining")).toBeInTheDocument();
    expect(screen.getByText(/^Expires /)).toBeInTheDocument();
    expect(screen.queryByText(/^Started /)).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows a paid tier with no expiry as active, with no meter (legacy perpetual grant)", () => {
    renderWithProviders(
      <SubscriptionStatusCard tier="ultra" tierStartedAt={null} tierExpiresAt={null} />,
      { locale: "en" },
    );

    expect(screen.getByText("ULTRA")).toBeInTheDocument();
    expect(screen.getByText("ACTIVE")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});
