import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import PricingPage from "./page";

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
  pageTitleFromKey: vi.fn(() => ({ title: "Pricing" })),
}));

const mockFindManyPlans = vi.fn();
const mockFindManyFeatures = vi.fn();
const mockFindUniqueUser = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: {
    plan: { findMany: (...args: unknown[]) => mockFindManyPlans(...args) },
    feature: { findMany: (...args: unknown[]) => mockFindManyFeatures(...args) },
    user: { findUnique: (...args: unknown[]) => mockFindUniqueUser(...args) },
  },
}));

const resolveCheckoutDiscount = vi.fn();
vi.mock("@/lib/discounts", () => ({
  resolveCheckoutDiscount: (...args: unknown[]) => resolveCheckoutDiscount(...args),
}));

vi.mock("./PricingTable", () => ({
  default: ({
    showYourPlan,
    currentPhase,
    graceEndsAt,
  }: {
    showYourPlan?: boolean;
    currentPhase?: string;
    graceEndsAt?: string | null;
  }) => (
    <div
      data-testid="pricing-table"
      data-show-your-plan={String(showYourPlan)}
      data-current-phase={currentPhase ?? ""}
      data-grace-ends-at={graceEndsAt ?? ""}
    />
  ),
}));

const defaultPlans = [
  {
    id: "p-free",
    key: "free",
    name: "Free",
    rank: 0,
    badge: null,
    description: "Free plan",
    order: 1,
    features: [],
    prices: [{ interval: "MONTH", amount: 0, savingPct: null, showSaving: false }],
  },
  {
    id: "p-prem",
    key: "premium",
    name: "Premium",
    rank: 1,
    badge: null,
    description: "Premium plan",
    order: 2,
    features: [],
    prices: [{ interval: "MONTH", amount: 99000, savingPct: null, showSaving: false }],
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  getRequestBrand.mockResolvedValue({ flags: { billing: true } });
  mockFindManyPlans.mockResolvedValue(defaultPlans);
  mockFindManyFeatures.mockResolvedValue([]);
  mockFindUniqueUser.mockResolvedValue({ isDemo: false });
  resolveCheckoutDiscount.mockResolvedValue(null);
});

describe("PricingPage — server page role tests", () => {
  it("passes showYourPlan=true when current user is a teacher", async () => {
    getCurrentUser.mockResolvedValue({
      id: "u-teach",
      role: "teacher",
      tier: "free",
      tierExpiresAt: null,
    });

    renderWithProviders(await PricingPage({ searchParams: Promise.resolve({}) }));

    const table = screen.getByTestId("pricing-table");
    expect(table).toHaveAttribute("data-show-your-plan", "true");
  });

  it("passes showYourPlan=false when current user is a student", async () => {
    getCurrentUser.mockResolvedValue({
      id: "u-stud",
      role: "student",
      tier: "free",
      tierExpiresAt: null,
    });

    renderWithProviders(await PricingPage({ searchParams: Promise.resolve({}) }));

    const table = screen.getByTestId("pricing-table");
    expect(table).toHaveAttribute("data-show-your-plan", "false");
  });

  it("passes showYourPlan=false when current user is an admin", async () => {
    getCurrentUser.mockResolvedValue({
      id: "u-admin",
      role: "admin",
      tier: "free",
      tierExpiresAt: null,
    });

    renderWithProviders(await PricingPage({ searchParams: Promise.resolve({}) }));

    const table = screen.getByTestId("pricing-table");
    expect(table).toHaveAttribute("data-show-your-plan", "false");
  });

  it("passes showYourPlan=false for unauthenticated visitors", async () => {
    getCurrentUser.mockResolvedValue(null);

    renderWithProviders(await PricingPage({ searchParams: Promise.resolve({}) }));

    const table = screen.getByTestId("pricing-table");
    expect(table).toHaveAttribute("data-show-your-plan", "false");
  });

  it("redirects to /courses when brand billing flag is false", async () => {
    getRequestBrand.mockResolvedValue({ flags: { billing: false } });

    await PricingPage({ searchParams: Promise.resolve({}) });

    expect(redirect).toHaveBeenCalledWith("/courses");
  });

  it("passes currentPhase='grace' and graceEndsAt when user is in grace, and 'active' with null when active", async () => {
    const expired2d = new Date(Date.now() - 2 * 86_400_000);
    getCurrentUser.mockResolvedValue({
      id: "u-grace",
      role: "teacher",
      tier: "premium",
      tierExpiresAt: expired2d,
    });

    renderWithProviders(await PricingPage({ searchParams: Promise.resolve({}) }));
    const graceTable = screen.getByTestId("pricing-table");
    expect(graceTable).toHaveAttribute("data-current-phase", "grace");
    expect(graceTable.getAttribute("data-grace-ends-at")).not.toBe("");

    getCurrentUser.mockResolvedValue({
      id: "u-active",
      role: "teacher",
      tier: "premium",
      tierExpiresAt: new Date(Date.now() + 10 * 86_400_000),
    });

    renderWithProviders(await PricingPage({ searchParams: Promise.resolve({}) }));
    const tables = screen.getAllByTestId("pricing-table");
    expect(tables[1]).toHaveAttribute("data-current-phase", "active");
    expect(tables[1]).toHaveAttribute("data-grace-ends-at", "");
  });

  it("passes graceEndsAt=null for a demo teacher whose tier expired (no grace promise)", async () => {
    const expired2d = new Date(Date.now() - 2 * 86_400_000);
    getCurrentUser.mockResolvedValue({
      id: "u-demo",
      role: "teacher",
      tier: "ultra",
      tierExpiresAt: expired2d,
    });
    mockFindUniqueUser.mockResolvedValue({ isDemo: true });

    renderWithProviders(await PricingPage({ searchParams: Promise.resolve({}) }));

    const table = screen.getByTestId("pricing-table");
    expect(table).toHaveAttribute("data-current-phase", "grace");
    expect(table).toHaveAttribute("data-grace-ends-at", "");
  });
});
