import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import PaymentOutcome, { type OutcomeOrder } from "./index";

const mockOrder: OutcomeOrder = {
  orderCode: "LH12345678",
  planKey: "premium",
  interval: "MONTH",
  amount: 99000,
  provider: "VietQR",
  expiresAt: "2026-12-11T00:00:00.000Z",
};

describe("PaymentOutcome", () => {
  it("renders the PAID status group with order details", () => {
    renderWithProviders(<PaymentOutcome status="PAID" order={mockOrder} role="student" />);
    expect(screen.getByText(/payment successful/i)).toBeInTheDocument();
    expect(screen.getByText("LH12345678")).toBeInTheDocument();
    expect(screen.getByText(/99.000/)).toBeInTheDocument();
    expect(screen.getByText("VietQR")).toBeInTheDocument();
  });

  it("teacher gets Today and plan buttons", () => {
    renderWithProviders(<PaymentOutcome status="PAID" order={mockOrder} role="teacher" />);
    const todayBtn = screen.getByRole("link", { name: /back to today/i });
    expect(todayBtn).toBeInTheDocument();
    expect(todayBtn).toHaveAttribute("href", "/teach");

    const planBtn = screen.getByRole("link", { name: /view your plan/i });
    expect(planBtn).toBeInTheDocument();
    expect(planBtn).toHaveAttribute("href", "/account/subscription");
  });

  it("student gets only the plan button", () => {
    renderWithProviders(<PaymentOutcome status="PAID" order={mockOrder} role="student" />);
    expect(screen.queryByRole("link", { name: /back to today/i })).not.toBeInTheDocument();
    const planBtn = screen.getByRole("link", { name: /view your plan/i });
    expect(planBtn).toBeInTheDocument();
    expect(planBtn).toHaveAttribute("href", "/account/subscription");
  });

  it("renders PENDING / verifying / unknown group with pollCount", () => {
    renderWithProviders(
      <PaymentOutcome status="verifying" order={mockOrder} pollCount={5} role="teacher" />,
    );
    expect(screen.getByText(/verifying payment/i)).toBeInTheDocument();
    expect(screen.getByText(/5\/30/)).toBeInTheDocument();
  });

  it("failed shows retry to /pricing and the no-charge line", () => {
    renderWithProviders(
      <PaymentOutcome status="FAILED" order={mockOrder} showNoCharge role="teacher" />,
    );
    expect(screen.getByText(/payment failed/i)).toBeInTheDocument();
    expect(screen.getByText(/you were not charged/i)).toBeInTheDocument();
    const retryBtn = screen.getByRole("link", { name: /try again|thử lại/i });
    expect(retryBtn).toBeInTheDocument();
    expect(retryBtn).toHaveAttribute("href", "/pricing");
  });

  it("admin role on PAID shows only plan button", () => {
    renderWithProviders(<PaymentOutcome status="PAID" order={mockOrder} role="admin" />);
    expect(screen.queryByRole("link", { name: /back to today/i })).not.toBeInTheDocument();
    const planBtn = screen.getByRole("link", { name: /view your plan/i });
    expect(planBtn).toBeInTheDocument();
    expect(planBtn).toHaveAttribute("href", "/account/subscription");
  });

  it("unknown status still offers a way out", () => {
    renderWithProviders(<PaymentOutcome status="unknown" order={null} role="student" />);
    const planBtn = screen.getByRole("link", { name: /view your plan/i });
    expect(planBtn).toBeInTheDocument();
    expect(planBtn).toHaveAttribute("href", "/account/subscription");
  });

  it("failed without showNoCharge omits no-charge line and keeps order code", () => {
    renderWithProviders(
      <PaymentOutcome status="FAILED" order={mockOrder} showNoCharge={false} role="teacher" />,
    );
    expect(screen.queryByText(/you were not charged/i)).not.toBeInTheDocument();
    expect(screen.getByText("LH12345678")).toBeInTheDocument();
  });

  it("receipt omits expiresAt TTL line", () => {
    renderWithProviders(<PaymentOutcome status="PAID" order={mockOrder} role="student" />);
    expect(screen.queryByText("2026-12-11T00:00:00.000Z")).not.toBeInTheDocument();
    expect(screen.queryByText(/valid until|hiệu lực/i)).not.toBeInTheDocument();
  });

  it("handles EXPIRED and CANCELED status appropriately", () => {
    renderWithProviders(
      <PaymentOutcome status="EXPIRED" order={mockOrder} showNoCharge role="student" />,
    );
    expect(screen.getByText(/you were not charged/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view plans|try again/i })).toHaveAttribute(
      "href",
      "/pricing",
    );
  });
});
