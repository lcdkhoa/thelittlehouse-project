import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, waitFor } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import PaymentSection from "./PaymentSection";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const order = (over = {}) => ({
  id: "o1",
  orderCode: "ORD-1",
  planKey: "premium",
  interval: "month",
  amount: 99000,
  provider: "VIETQR",
  status: "PAID",
  createdAt: new Date("2026-07-01T00:00:00Z").toISOString(),
  ...over,
});

const renderT = (orders: ReturnType<typeof order>[]) =>
  render(
    <ThemeProvider theme={appTheme}>
      <PaymentSection
        userTier="premium"
        tierStartedAt={new Date("2026-06-01T00:00:00Z").toISOString()}
        tierExpiresAt={new Date("2026-08-01T00:00:00Z").toISOString()}
        benefits={[]}
        orders={orders}
      />
    </ThemeProvider>,
  );

describe("PaymentSection", () => {
  it("renders the order-history rows with mono code and uppercased plan", async () => {
    renderT([order(), order({ id: "o2", orderCode: "ORD-2", planKey: "ultra" })]);
    expect(screen.getByText("ORD-1")).toBeInTheDocument();
    expect(screen.getByText("ORD-2")).toBeInTheDocument();
    // PREMIUM also appears in the status card, so allow multiple; ULTRA is
    // unique to the order row.
    expect(screen.getAllByText("PREMIUM").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("ULTRA")).toBeInTheDocument();
    // dates render after mount
    await waitFor(() => expect(screen.getAllByText("VIETQR").length).toBeGreaterThanOrEqual(1));
  });

  it("shows the empty message when there are no orders", () => {
    renderT([]);
    expect(screen.getByText("account.payment.noOrders")).toBeInTheDocument();
  });
});
