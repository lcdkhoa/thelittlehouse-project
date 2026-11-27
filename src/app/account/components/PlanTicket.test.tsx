import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import type { AccountTicketData } from "@/lib/account-ticket";
import PlanTicket from "./PlanTicket";
import { formatVnd } from "@/utils/format";

const NOW = new Date("2026-11-11T00:00:00Z");

const iso = (daysFromNow: number) =>
  new Date(NOW.getTime() + daysFromNow * 86_400_000).toISOString();

const baseData: AccountTicketData = {
  role: "teacher",
  billing: true,
  planKey: "premium",
  planName: "Premium",
  phase: "active",
  tierStartedAt: null,
  tierExpiresAt: null,
  graceEndsAt: null,
  renewUrl: null,
  seats: null,
  period: null,
  hasPassword: true,
  memberSince: null,
};

const makeData = (overrides: Partial<AccountTicketData> = {}): AccountTicketData => ({
  ...baseData,
  ...overrides,
});

describe("PlanTicket", () => {
  let nowSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    nowSpy = vi.spyOn(Date, "now").mockReturnValue(NOW.getTime());
  });

  afterEach(() => {
    nowSpy.mockRestore();
  });

  it("shows the plan, days remaining, and both dates when active", () => {
    renderWithProviders(
      <PlanTicket
        data={makeData({
          planKey: "ultra",
          tierStartedAt: iso(-43),
          tierExpiresAt: iso(47),
          period: { interval: "MONTH", amount: 399000 },
        })}
        planName="Ultra"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );

    expect(screen.getByText("Ultra")).toBeInTheDocument();
    expect(screen.getByText(/47 days remaining/)).toBeInTheDocument();
    expect(screen.getByText(/^Started/)).toBeInTheDocument();
    expect(screen.getByText(/^Expires/)).toBeInTheDocument();
  });

  it("shows different margin text color for expiring soon (5 days) vs normal (47 days)", () => {
    const { unmount } = renderWithProviders(
      <PlanTicket
        data={makeData({
          planKey: "premium",
          tierStartedAt: iso(-25),
          tierExpiresAt: iso(5),
        })}
        planName="Premium"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );

    const soonCell = screen.getByText(/^Expires/);
    const soonColor = getComputedStyle(soonCell).color;
    unmount();

    renderWithProviders(
      <PlanTicket
        data={makeData({
          planKey: "premium",
          tierStartedAt: iso(-25),
          tierExpiresAt: iso(47),
        })}
        planName="Premium"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );

    const normalCell = screen.getByText(/^Expires/);
    const normalColor = getComputedStyle(normalCell).color;

    expect(soonColor).not.toBe(normalColor);
  });

  it("admin variant renders no tier body rows (started, expires, seats, period)", () => {
    renderWithProviders(
      <PlanTicket
        data={makeData({
          role: "admin",
          planKey: "free",
          tierStartedAt: iso(-43),
          tierExpiresAt: iso(47),
          period: { interval: "MONTH", amount: 399000 },
          seats: { used: 10, limit: 30 },
        })}
        planName="Admin"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );

    expect(screen.getByText("Admins have no plan")).toBeInTheDocument();
    expect(screen.queryByText(/^Started/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Expires/)).not.toBeInTheDocument();
    expect(screen.queryByText(/seats/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/billing/i)).not.toBeInTheDocument();
  });

  it("admin body shows the role row", () => {
    renderWithProviders(
      <PlanTicket
        data={makeData({
          role: "admin",
          planKey: "free",
        })}
        planName="Admin"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );

    expect(screen.getByText("Role")).toBeInTheDocument();
    expect(screen.getByText("Administrator")).toBeInTheDocument();
  });

  it("shows no expires row and no days on the free plan", () => {
    renderWithProviders(
      <PlanTicket
        data={makeData({
          planKey: "free",
          tierStartedAt: null,
          tierExpiresAt: null,
        })}
        planName="Free"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );

    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.queryByText("Expires")).not.toBeInTheDocument();
    expect(screen.queryByText(/days remaining/)).not.toBeInTheDocument();
  });

  it("omits the started row when the start is unknown", () => {
    renderWithProviders(
      <PlanTicket
        data={makeData({
          planKey: "ultra",
          tierStartedAt: null,
          tierExpiresAt: iso(20),
        })}
        planName="Ultra"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );

    expect(screen.getByText(/20 days remaining/)).toBeInTheDocument();
    expect(screen.getByText(/^Expires/)).toBeInTheDocument();
    expect(screen.queryByText(/^Started/)).not.toBeInTheDocument();
  });

  it("shows no expires row and no days for a paid plan without an expiry", () => {
    renderWithProviders(
      <PlanTicket
        data={makeData({
          planKey: "ultra",
          tierStartedAt: null,
          tierExpiresAt: null,
        })}
        planName="Ultra"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );

    expect(screen.getByText("Ultra")).toBeInTheDocument();
    expect(screen.queryByText(/^Expires/)).not.toBeInTheDocument();
    expect(screen.queryByText(/days remaining/)).not.toBeInTheDocument();
  });

  it("paid renew links to /upgrade?plan=premium", () => {
    renderWithProviders(
      <PlanTicket
        data={makeData({
          planKey: "premium",
          period: { interval: "MONTH", amount: 199000 },
        })}
        planName="Premium"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );

    expect(screen.getByRole("link", { name: /renew/i })).toHaveAttribute(
      "href",
      "/upgrade?plan=premium",
    );
  });

  it("free shows the register button to /pricing", () => {
    renderWithProviders(
      <PlanTicket data={makeData({ planKey: "free" })} planName="Free" monthlyPrice={null} />,
      { locale: "en" },
    );

    expect(screen.getByRole("link", { name: "Choose a plan" })).toHaveAttribute("href", "/pricing");
  });

  it("admin has no plan buttons", () => {
    renderWithProviders(
      <PlanTicket
        data={makeData({ role: "admin", planKey: "free" })}
        planName="Admin"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("admin stub shows no plan name", () => {
    renderWithProviders(
      <PlanTicket
        data={makeData({ role: "admin", planKey: "free" })}
        planName="Gói Cao Cấp"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );

    expect(screen.getByText("Admins have no plan")).toBeInTheDocument();
    expect(screen.queryByText("Gói Cao Cấp")).not.toBeInTheDocument();
  });

  it("no period hides the billing row", () => {
    renderWithProviders(
      <PlanTicket
        data={makeData({ planKey: "premium", period: null })}
        planName="Premium"
        monthlyPrice={199000}
      />,
      { locale: "en" },
    );

    expect(screen.queryByText("Billing")).not.toBeInTheDocument();
  });

  it("paid with a period shows the billing row with interval and amount", () => {
    renderWithProviders(
      <PlanTicket
        data={makeData({
          planKey: "premium",
          period: { interval: "QUARTER", amount: 483000 },
        })}
        planName="Premium"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );

    expect(screen.getByText("Billing")).toBeInTheDocument();
    const billingRow = screen
      .getAllByRole("listitem")
      .find((li) => li.textContent?.includes("Billing"));
    expect(billingRow).toBeDefined();
    expect(billingRow).toHaveTextContent(/Quarterly/);
    expect(billingRow).toHaveTextContent(formatVnd(483000, "en"));
  });

  it("phase='grace' shows warning alert with expiry & graceEnd dates and links Renew to data.renewUrl", () => {
    const expiresIso = iso(-3);
    const graceEndIso = iso(4);
    renderWithProviders(
      <PlanTicket
        data={makeData({
          planKey: "premium",
          phase: "grace",
          tierStartedAt: iso(-33),
          tierExpiresAt: expiresIso,
          graceEndsAt: graceEndIso,
          renewUrl: "/upgrade?plan=premium&interval=YEAR",
          period: { interval: "YEAR", amount: 990000 },
        })}
        planName="Premium"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/11\/08\/2026/);
    expect(alert).toHaveTextContent(/11\/15\/2026/);
    expect(screen.getByRole("link", { name: /renew/i })).toHaveAttribute(
      "href",
      "/upgrade?plan=premium&interval=YEAR",
    );
    const expiresRow = screen
      .getAllByRole("listitem")
      .find((li) => li.textContent?.includes("Expires"));
    expect(expiresRow).toBeDefined();
    expect(expiresRow).toHaveTextContent(/11\/08\/2026/);
    expect(expiresRow).not.toHaveTextContent(/days remaining/i);
  });

  it("phase='grace' with graceEndsAt=null (demo) shows 24h Free-downgrade alert without grace promise", () => {
    renderWithProviders(
      <PlanTicket
        data={makeData({
          planKey: "ultra",
          phase: "grace",
          tierStartedAt: iso(-15),
          tierExpiresAt: iso(-1),
          graceEndsAt: null,
          renewUrl: "/upgrade?plan=ultra&interval=MONTH",
        })}
        planName="Ultra"
        monthlyPrice={null}
      />,
      { locale: "vi" },
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("sẽ chuyển về Free trong vòng 24 giờ");
    expect(alert).not.toHaveTextContent("đến hết");
  });

  it("does not show grace alert when active (>7d), expiring soon (<=7d), or free", () => {
    const { rerender } = renderWithProviders(
      <PlanTicket
        data={makeData({
          planKey: "premium",
          phase: "active",
          tierExpiresAt: iso(47),
          graceEndsAt: iso(54),
          renewUrl: "/upgrade?plan=premium&interval=MONTH",
        })}
        planName="Premium"
        monthlyPrice={null}
      />,
      { locale: "en" },
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    rerender(
      <PlanTicket
        data={makeData({
          planKey: "premium",
          phase: "active",
          tierExpiresAt: iso(5),
          graceEndsAt: iso(12),
          renewUrl: "/upgrade?plan=premium&interval=MONTH",
        })}
        planName="Premium"
        monthlyPrice={null}
      />,
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    rerender(
      <PlanTicket
        data={makeData({
          planKey: "free",
          phase: "free",
          tierExpiresAt: null,
          graceEndsAt: null,
          renewUrl: null,
        })}
        planName="Free"
        monthlyPrice={null}
      />,
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
