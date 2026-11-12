import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import AccountSubscriptionPage from "./page";

const redirect = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  redirect: (url: string) => redirect(url),
}));

const getRequestBrand = vi.fn();
vi.mock("@/brands/server", () => ({
  getRequestBrand: () => getRequestBrand(),
}));

const getCurrentUser = vi.fn();
vi.mock("@/lib/auth", () => ({
  getCurrentUser: () => getCurrentUser(),
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => key,
}));

vi.mock("@/lib/page-metadata", () => ({
  pageTitleFromKey: vi.fn(() => ({ title: "Subscription" })),
}));

const getAccountTicketData = vi.fn();
vi.mock("@/lib/account-ticket", () => ({
  getAccountTicketData: (...args: unknown[]) => getAccountTicketData(...args),
}));

vi.mock("@/lib/entitlements", () => ({
  getCatalog: vi.fn().mockResolvedValue({ catalog: {} }),
}));

vi.mock("@/lib/entitlements-core", () => ({
  resolveValue: vi.fn().mockReturnValue(60),
}));

const mockFindManyPlans = vi.fn();
const mockFindManyOrders = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: {
    plan: { findMany: (...args: unknown[]) => mockFindManyPlans(...args) },
    order: { findMany: (...args: unknown[]) => mockFindManyOrders(...args) },
  },
}));

vi.mock("@/app/account/components/PlanTicket", () => ({
  default: ({ data, planName }: { data: { planKey: string }; planName: string }) => (
    <div data-testid="plan-ticket" data-plan-key={data.planKey} data-plan-name={planName} />
  ),
}));

vi.mock("@/components/Auth/PlanBenefits", () => ({
  default: ({ tier, seatsUsed }: { tier: string; seatsUsed?: number }) => (
    <div data-testid="plan-benefits" data-tier={tier} data-seats-used={seatsUsed} />
  ),
}));

vi.mock("@/app/account/components/PlanSummaryStrip", () => ({
  default: ({ currentKey }: { currentKey?: string }) => (
    <div data-testid="plan-summary-strip" data-current-key={currentKey} />
  ),
}));

vi.mock("@/components/Auth/PaymentSection", () => ({
  default: ({ orders }: { orders?: unknown[] }) => (
    <div data-testid="payment-section" data-orders-count={orders?.length ?? 0} />
  ),
}));

const defaultPlans = [
  { key: "free", name: "Free", prices: [{ amount: 0 }] },
  { key: "premium", name: "Premium", prices: [{ amount: 99000 }] },
  { key: "ultra", name: "Ultra", prices: [{ amount: 299000 }] },
];

beforeEach(() => {
  vi.clearAllMocks();
  getRequestBrand.mockResolvedValue({ flags: { billing: true } });
  mockFindManyPlans.mockResolvedValue(defaultPlans);
  mockFindManyOrders.mockResolvedValue([]);
});

describe("AccountSubscriptionPage — server page role tests", () => {
  it("teacher sees ticket, benefits, strip with currentKey=premium, and payment history", async () => {
    getCurrentUser.mockResolvedValue({
      id: "u-teacher",
      role: "teacher",
      tier: "premium",
      tierExpiresAt: null,
    });
    getAccountTicketData.mockResolvedValue({
      planKey: "premium",
      role: "teacher",
      seats: { used: 12, limit: 60 },
    });

    renderWithProviders(await AccountSubscriptionPage());

    expect(screen.getByTestId("plan-ticket")).toBeInTheDocument();
    expect(screen.getByTestId("plan-benefits")).toBeInTheDocument();
    const strip = screen.getByTestId("plan-summary-strip");
    expect(strip).toHaveAttribute("data-current-key", "premium");
    expect(screen.getByTestId("payment-section")).toBeInTheDocument();
    expect(screen.queryByText("account.payment.studentTitle")).not.toBeInTheDocument();
  });

  it("admin sees ticket and history, but NO benefits and strip currentKey is empty string", async () => {
    getCurrentUser.mockResolvedValue({
      id: "u-admin",
      role: "admin",
      tier: "free",
      tierExpiresAt: null,
    });
    getAccountTicketData.mockResolvedValue({
      planKey: "free",
      role: "admin",
      seats: null,
    });

    renderWithProviders(await AccountSubscriptionPage());

    expect(screen.getByTestId("plan-ticket")).toBeInTheDocument();
    expect(screen.queryByTestId("plan-benefits")).not.toBeInTheDocument();
    const strip = screen.getByTestId("plan-summary-strip");
    expect(strip).toHaveAttribute("data-current-key", "");
    expect(screen.getByTestId("payment-section")).toBeInTheDocument();
  });

  it("student sees student stub, and NO ticket, benefits, strip, or history", async () => {
    getCurrentUser.mockResolvedValue({
      id: "u-student",
      role: "student",
      tier: "free",
      tierExpiresAt: null,
    });

    renderWithProviders(await AccountSubscriptionPage());

    expect(screen.getByText("account.payment.studentTitle")).toBeInTheDocument();
    expect(screen.queryByTestId("plan-ticket")).not.toBeInTheDocument();
    expect(screen.queryByTestId("plan-benefits")).not.toBeInTheDocument();
    expect(screen.queryByTestId("plan-summary-strip")).not.toBeInTheDocument();
    expect(screen.queryByTestId("payment-section")).not.toBeInTheDocument();
  });

  it("redirects to /courses when billing is disabled on the brand", async () => {
    getRequestBrand.mockResolvedValue({ flags: { billing: false } });

    await AccountSubscriptionPage();

    expect(redirect).toHaveBeenCalledWith("/courses");
  });
});
