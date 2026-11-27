import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../../test/render";
import type { SubscriptionStatus } from "@/lib/subscription";
import SubscriptionBanner from "./SubscriptionBanner";

const expiringStatus: SubscriptionStatus = {
  phase: "active",
  tier: "premium",
  expiresAt: "2026-12-10T00:00:00.000Z",
  graceEndsAt: "2026-12-17T00:00:00.000Z",
  expiringSoon: true,
  renewUrl: "/upgrade?plan=premium&interval=YEAR",
};

const graceStatus: SubscriptionStatus = {
  phase: "grace",
  tier: "premium",
  expiresAt: "2026-12-01T00:00:00.000Z",
  graceEndsAt: "2026-12-08T00:00:00.000Z",
  expiringSoon: false,
  renewUrl: "/upgrade?plan=premium&interval=MONTH",
};

describe("SubscriptionBanner", () => {
  it("renders nothing for null, free, or active (>7d) statuses", () => {
    const { container, rerender } = renderWithProviders(<SubscriptionBanner status={null} />, {
      locale: "en",
    });
    expect(container).toBeEmptyDOMElement();

    rerender(
      <SubscriptionBanner
        status={{
          phase: "free",
          tier: "free",
          expiresAt: null,
          graceEndsAt: null,
          expiringSoon: false,
          renewUrl: null,
        }}
      />,
    );
    expect(container).toBeEmptyDOMElement();

    rerender(
      <SubscriptionBanner
        status={{
          ...expiringStatus,
          expiringSoon: false,
        }}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders warning alert with expiry date and renew link when active expiringSoon", () => {
    renderWithProviders(<SubscriptionBanner status={expiringStatus} />, { locale: "vi" });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("10/12/2026");
    expect(screen.getByRole("link", { name: "Gia hạn" })).toHaveAttribute(
      "href",
      "/upgrade?plan=premium&interval=YEAR",
    );
  });

  it("renders error alert with expiry and grace-end dates and renew link in grace", () => {
    renderWithProviders(<SubscriptionBanner status={graceStatus} />, { locale: "vi" });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("01/12/2026");
    expect(alert).toHaveTextContent("08/12/2026");
    expect(screen.getByRole("link", { name: "Gia hạn" })).toHaveAttribute(
      "href",
      "/upgrade?plan=premium&interval=MONTH",
    );
  });

  it("renders 24h demo expiry message without grace promise when phase='grace' and graceEndsAt=null", () => {
    renderWithProviders(<SubscriptionBanner status={{ ...graceStatus, graceEndsAt: null }} />, {
      locale: "vi",
    });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("01/12/2026");
    expect(alert).toHaveTextContent("sẽ chuyển về Free trong vòng 24 giờ");
    expect(alert).not.toHaveTextContent("đến hết");
  });
});
