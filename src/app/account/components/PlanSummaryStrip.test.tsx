import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import PlanSummaryStrip, { type PlanSummary } from "./PlanSummaryStrip";

const plans: PlanSummary[] = [
  { key: "premium", name: "Premium", seatCap: 30, monthly: 199000 },
  { key: "free", name: "Free", seatCap: null, monthly: 0 },
];

describe("PlanSummaryStrip", () => {
  it("marks the current plan and links to /pricing", () => {
    renderWithProviders(<PlanSummaryStrip plans={plans} currentKey="premium" />, {
      locale: "en",
    });

    expect(screen.getByText("current")).toBeInTheDocument();
    expect(screen.getByText("30 students")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Full comparison on Pricing" })).toHaveAttribute(
      "href",
      "/pricing",
    );
  });

  it("null seat cap shows no student count", () => {
    renderWithProviders(
      <PlanSummaryStrip
        plans={[{ key: "free", name: "Free", seatCap: null, monthly: null }]}
        currentKey="free"
      />,
      { locale: "en" },
    );

    expect(screen.queryByText(/students/)).not.toBeInTheDocument();
  });

  it("does not print 0 ₫ for paid plans with null monthly price, only for free", () => {
    renderWithProviders(
      <PlanSummaryStrip
        plans={[
          { key: "free", name: "Free", seatCap: 15, monthly: 0 },
          { key: "ultra", name: "Ultra", seatCap: 100, monthly: null },
        ]}
        currentKey=""
      />,
      { locale: "vi" },
    );

    expect(screen.getByText("0 ₫")).toBeInTheDocument();
    expect(screen.getAllByText("0 ₫")).toHaveLength(1);
    expect(screen.queryByText(/đang dùng/i)).not.toBeInTheDocument();
  });
});
